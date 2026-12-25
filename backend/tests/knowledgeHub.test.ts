/**
 * Knowledge Hub (Admin → Knowledge Hub, public at /history): administrators manage categories and
 * articles through draft → published → draft / archived → draft → deleted, switch articles and
 * categories on and off, feature them, and get picture suggestions. Visitors only ever see articles
 * that are published, enabled and in an enabled category — by list, featured row, related list and
 * direct address alike. Normal accounts can reach none of the admin API.
 */
import './setupTestEnv';

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { createApp } from '../src/app';
import { User } from '../src/models/User';
import { KnowledgeArticle } from '../src/models/KnowledgeArticle';
import { ActivityLog } from '../src/models/ActivityLog';
import { flushBackgroundTasks } from '../src/services/backgroundTasks';
import { downloadSuggestedImage, setImageSearchProvider, WikimediaCommonsProvider } from '../src/services/knowledge/imageSearch';
import { publicContent } from '../src/services/publicContent';

const PASSWORD = 'Strong-Passw0rd';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
let admin: string;
let member: string;
let adminId: string;

type Res = { status: number; data: any; meta?: any; error?: { message: string; code?: string; details?: any } };

async function call(method: string, path: string, body?: unknown, cookie?: string): Promise<Res> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await flushBackgroundTasks();
  const json = (await res.json().catch(() => null)) as { data?: any; meta?: any; error?: Res['error'] } | null;
  return { status: res.status, data: json?.data, meta: json?.meta, error: json?.error };
}

async function login(path: string, email: string) {
  const res = await fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const cookie = (res.headers.get('set-cookie') ?? '').match(/mt_session=[^;]+/)?.[0];
  assert.ok(cookie, `signed in as ${email}`);
  return cookie;
}

const as = {
  get: (path: string) => call('GET', path, undefined, admin),
  post: (path: string, body?: unknown) => call('POST', path, body, admin),
  patch: (path: string, body: unknown) => call('PATCH', path, body, admin),
  delete: (path: string, body?: unknown) => call('DELETE', path, body, admin),
};

const paragraph = (text: string) => ({ type: 'paragraph', text });

function article(category: string, extra: Record<string, unknown> = {}) {
  return {
    title: 'World War II',
    shortDescription: 'The global war of 1939 to 1945.',
    category,
    content: [{ type: 'heading', text: 'Overview', level: 2 }, paragraph('The war began on **1 September 1939**.')],
    eventDate: '1939-09-01',
    eventDateLabel: '1939 – 1945',
    location: 'Worldwide',
    people: ['Winston Churchill', 'Franklin D. Roosevelt'],
    tags: ['War', 'Europe', 'war'],
    importantFacts: ['About 70–85 million people died.'],
    timeline: [
      { date: '1939', title: 'Invasion of Poland', description: 'Germany invades Poland.' },
      { date: '1945', title: 'End of the war', description: '' },
    ],
    ...extra,
  };
}

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), KnowledgeArticle.init()]);
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  const [root] = await User.create([
    { name: 'Root', email: 'root@example.com', role: 'admin', passwordHash },
    { name: 'Ella', email: 'ella@example.com', role: 'user', passwordHash },
  ]);
  adminId = String(root._id);
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  admin = await login('/api/auth/admin/login', 'root@example.com');
  member = await login('/api/auth/login', 'ella@example.com');
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});

let history: string;
let music: string;

test('normal accounts and visitors cannot reach any Knowledge Hub admin endpoint', async () => {
  for (const [method, path] of [
    ['GET', '/api/admin/knowledge/stats'],
    ['GET', '/api/admin/knowledge/articles'],
    ['POST', '/api/admin/knowledge/articles'],
    ['POST', '/api/admin/knowledge/categories'],
    ['GET', '/api/admin/knowledge/image-suggestions?q=war'],
  ] as const) {
    assert.equal((await call(method, path, method === 'POST' ? {} : undefined, member)).status, 403, `${method} ${path} as a normal account`);
    assert.equal((await call(method, path, method === 'POST' ? {} : undefined)).status, 401, `${method} ${path} signed out`);
  }
});

test('categories: suggested set, create, duplicate names refused, list with counts', async () => {
  const suggested = await as.post('/api/admin/knowledge/categories/suggested');
  assert.equal(suggested.status, 201);
  assert.deepEqual(suggested.data.created, ['History', 'General Knowledge', 'Science', 'Music', 'Culture']);
  assert.deepEqual((await as.post('/api/admin/knowledge/categories/suggested')).data.created, [], 'running it again adds nothing');

  assert.equal((await as.post('/api/admin/knowledge/categories', { name: 'history' })).status, 409, 'names are unique, case ignored');
  const created = await as.post('/api/admin/knowledge/categories', { name: 'Sports', description: 'Games and records' });
  assert.equal(created.status, 201);
  assert.equal(created.data.slug, 'sports');

  const list = await as.get('/api/admin/knowledge/categories');
  assert.equal(list.status, 200);
  assert.equal(list.data.length, 6);
  history = list.data.find((c: any) => c.name === 'History').id;
  music = list.data.find((c: any) => c.name === 'Music').id;
  assert.equal(list.data[0].articles, 0);
});

test('an article is created as a draft with the session admin as author, cleaned and validated', async () => {
  const res = await as.post('/api/admin/knowledge/articles', {
    ...article(history),
    title: '  World War II <script>alert(1)</script> ',
    shortDescription: 'The global war<b> of</b> 1939 to 1945.',
  });
  assert.equal(res.status, 201, JSON.stringify(res.error));
  assert.equal(res.data.status, 'draft');
  assert.equal(res.data.title, 'World War II alert(1)', 'tags are stripped from text');
  assert.equal(res.data.shortDescription, 'The global war of 1939 to 1945.');
  assert.equal(res.data.slug, 'world-war-ii-alert-1');
  assert.deepEqual(res.data.tags, ['war', 'europe'], 'tags are lower-cased and de-duplicated');
  assert.equal(res.data.category.name, 'History');
  assert.equal(res.data.featured, false);
  const stored = await KnowledgeArticle.findById(res.data.id);
  assert.equal(String(stored!.createdBy), adminId);

  // createdBy from the client is refused outright (strict body), never stored.
  const forged = await as.post('/api/admin/knowledge/articles', { ...article(history), createdBy: new mongoose.Types.ObjectId().toString() });
  assert.equal(forged.status, 400);

  // Unsafe links and pictures are refused.
  assert.equal((await as.post('/api/admin/knowledge/articles', { ...article(history), sourceUrl: 'javascript:alert(1)' })).status, 400);
  assert.equal((await as.post('/api/admin/knowledge/articles', { ...article(history), coverImage: 'data:image/png;base64,AAAA' })).status, 400);
  assert.equal((await as.post('/api/admin/knowledge/articles', { ...article(history), category: new mongoose.Types.ObjectId().toString() })).status, 400, 'unknown category');
  assert.equal((await as.post('/api/admin/knowledge/articles', { ...article(history), title: '   ' })).status, 400, 'a title is required');
  await KnowledgeArticle.deleteMany({});
});

let ww2: string;
let independence: string;

test('publishing checks completeness; unpublish, archive, restore and delete follow the lifecycle', async () => {
  const draft = await as.post('/api/admin/knowledge/articles', { ...article(history), shortDescription: '', content: [] });
  assert.equal(draft.status, 201);
  ww2 = draft.data.id;

  const refused = await as.post(`/api/admin/knowledge/articles/${ww2}/publish`);
  assert.equal(refused.status, 400);
  assert.equal(refused.error?.code, 'ARTICLE_INCOMPLETE');
  assert.deepEqual(
    refused.error?.details.map((d: any) => d.path),
    ['shortDescription', 'content'],
  );

  const saved = await as.patch(`/api/admin/knowledge/articles/${ww2}`, article(history));
  assert.equal(saved.status, 200);
  const published = await as.post(`/api/admin/knowledge/articles/${ww2}/publish`);
  assert.equal(published.status, 200);
  assert.equal(published.data.status, 'published');
  assert.ok(published.data.publishedAt);

  // A published article must stay complete.
  assert.equal((await as.patch(`/api/admin/knowledge/articles/${ww2}`, { ...article(history), content: [] })).status, 400);

  const unpublished = await as.post(`/api/admin/knowledge/articles/${ww2}/unpublish`);
  assert.equal(unpublished.data.status, 'draft');
  assert.equal((await as.post(`/api/admin/knowledge/articles/${ww2}/unpublish`)).status, 409, 'a draft cannot be unpublished');

  // Delete only from the archive, with DELETE typed.
  assert.equal((await as.delete(`/api/admin/knowledge/articles/${ww2}`, { confirm: 'DELETE' })).status, 409, 'not archived yet');
  const archived = await as.post(`/api/admin/knowledge/articles/${ww2}/archive`);
  assert.equal(archived.data.status, 'archived');
  assert.equal((await as.post(`/api/admin/knowledge/articles/${ww2}/publish`)).status, 409, 'restore before publishing');
  const restored = await as.post(`/api/admin/knowledge/articles/${ww2}/restore`);
  assert.equal(restored.data.status, 'draft');
  assert.equal((await as.post(`/api/admin/knowledge/articles/${ww2}/publish`)).status, 200);

  // A second, published straight away.
  const created = await as.post('/api/admin/knowledge/articles', {
    ...article(history, { title: 'Indian Independence', shortDescription: 'India became independent on 15 August 1947.', eventDate: '1947-08-15', tags: ['india', 'war'], status: 'published' }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.status, 'published');
  independence = created.data.id;

  // A third to delete for good.
  const doomed = await as.post('/api/admin/knowledge/articles', article(music, { title: 'Temporary' }));
  await as.post(`/api/admin/knowledge/articles/${doomed.data.id}/archive`);
  assert.equal((await as.delete(`/api/admin/knowledge/articles/${doomed.data.id}`, { confirm: 'yes' })).status, 400, 'DELETE must be typed');
  assert.equal((await as.delete(`/api/admin/knowledge/articles/${doomed.data.id}`, { confirm: 'DELETE' })).status, 200);
  assert.equal(await KnowledgeArticle.countDocuments({ _id: doomed.data.id }), 0);

  const actions = (await ActivityLog.find({ action: /^knowledge_article_/ })).map((l) => l.action);
  for (const a of ['knowledge_article_created', 'knowledge_article_published', 'knowledge_article_unpublished', 'knowledge_article_archived', 'knowledge_article_restored', 'knowledge_article_deleted']) {
    assert.ok(actions.includes(a as never), `${a} is audited`);
  }
});

test('visitors see only published + enabled articles in enabled categories, by every route', async () => {
  const draft = await as.post('/api/admin/knowledge/articles', article(history, { title: 'Hiroshima and Nagasaki', shortDescription: 'August 1945.' }));
  const visible = async () => (await call('GET', '/api/content/knowledge')).data.articles.map((a: any) => a.title).sort();

  assert.deepEqual(await visible(), ['Indian Independence', 'World War II']);
  assert.equal((await call('GET', `/api/content/knowledge/articles/${draft.data.slug}`)).status, 404, 'a draft has no public address');

  // Disabled: gone from the list and from its own address; the admin still reads it.
  const ww2Slug = (await as.get(`/api/admin/knowledge/articles/${ww2}`)).data.slug;
  assert.equal((await call('GET', `/api/content/knowledge/articles/${ww2Slug}`)).status, 200);
  assert.equal((await as.patch(`/api/admin/knowledge/articles/${ww2}/enabled`, { isEnabled: false })).data.isEnabled, false);
  assert.deepEqual(await visible(), ['Indian Independence']);
  assert.equal((await call('GET', `/api/content/knowledge/articles/${ww2Slug}`)).status, 404);
  await assert.rejects(publicContent.article(ww2Slug), (err: any) => err.statusCode === 404, 'the in-process reader agrees');
  assert.equal((await as.get(`/api/admin/knowledge/articles/${ww2}`)).status, 200);
  await as.patch(`/api/admin/knowledge/articles/${ww2}/enabled`, { isEnabled: true });

  // A disabled category hides everything in it.
  await as.patch(`/api/admin/knowledge/categories/${history}`, { isEnabled: false });
  assert.deepEqual(await visible(), []);
  assert.equal((await call('GET', `/api/content/knowledge/articles/${ww2Slug}`)).status, 404);
  await as.patch(`/api/admin/knowledge/categories/${history}`, { isEnabled: true });

  // The detail page: content, timeline, facts, related (shared tag / same category), no author ids.
  const detail = await call('GET', `/api/content/knowledge/articles/${ww2Slug}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.article.timeline.length, 2);
  assert.equal(detail.data.article.category.slug, 'history');
  assert.deepEqual(detail.data.related.map((r: any) => r.title), ['Indian Independence']);
  assert.doesNotMatch(JSON.stringify(detail.data), /createdBy|updatedBy|"id"/);

  // Search: title, people, tags, place and category name; category filter; unknown category is empty.
  const search = async (q: string) => (await call('GET', `/api/content/knowledge?q=${encodeURIComponent(q)}`)).data.articles.length;
  assert.equal(await search('churchill'), 2);
  assert.equal(await search('independence'), 1);
  assert.equal(await search('history'), 2, 'by category name');
  assert.equal(await search('(['), 0, 'regex characters are searched literally');
  assert.equal((await call('GET', '/api/content/knowledge?category=music')).data.articles.length, 0);
  assert.equal((await call('GET', '/api/content/knowledge?category=history&sort=oldest-event')).data.articles[0].title, 'World War II');
  assert.equal((await call('GET', '/api/content/knowledge?page=abc&utm_source=x')).status, 200, 'odd query values fall back to defaults');
});

test('featured: only public ones appear, archived ones are refused, archiving clears it', async () => {
  const f = await as.patch(`/api/admin/knowledge/articles/${ww2}/featured`, { featured: true });
  assert.equal(f.status, 200);
  assert.equal(f.data.featured, true);
  assert.deepEqual((await call('GET', '/api/content/knowledge')).data.featured.map((a: any) => a.title), ['World War II']);

  await as.patch(`/api/admin/knowledge/articles/${ww2}/enabled`, { isEnabled: false });
  assert.deepEqual((await call('GET', '/api/content/knowledge')).data.featured, [], 'disabled is never featured publicly');
  await as.patch(`/api/admin/knowledge/articles/${ww2}/enabled`, { isEnabled: true });

  await as.post(`/api/admin/knowledge/articles/${independence}/archive`);
  assert.equal((await as.patch(`/api/admin/knowledge/articles/${independence}/featured`, { featured: true })).status, 400);
  const archivedFeatured = await as.post(`/api/admin/knowledge/articles/${ww2}/archive`);
  assert.equal(archivedFeatured.data.featured, false, 'archiving removes it from Featured');
  await as.post(`/api/admin/knowledge/articles/${ww2}/restore`);
  await as.post(`/api/admin/knowledge/articles/${ww2}/publish`);
  await as.post(`/api/admin/knowledge/articles/${independence}/restore`);
});

test('admin list: tabs, counts, filters, search, sort and paging come from the database', async () => {
  const stats = (await as.get('/api/admin/knowledge/stats')).data;
  // ww2 published; independence draft (restored); hiroshima draft.
  assert.deepEqual({ ...stats, categories: undefined }, { total: 3, published: 1, drafts: 2, disabled: 0, archived: 0, featured: 0, categories: undefined });

  await as.patch(`/api/admin/knowledge/articles/${independence}/enabled`, { isEnabled: false });
  const tab = async (view: string, extra = '') => (await as.get(`/api/admin/knowledge/articles?view=${view}${extra}`)).data.map((a: any) => a.title).sort();
  assert.deepEqual(await tab('all'), ['Hiroshima and Nagasaki', 'Indian Independence', 'World War II']);
  assert.deepEqual(await tab('published'), ['World War II']);
  assert.deepEqual(await tab('draft'), ['Hiroshima and Nagasaki', 'Indian Independence']);
  assert.deepEqual(await tab('disabled'), ['Indian Independence']);
  assert.deepEqual(await tab('archived'), []);
  assert.deepEqual(await tab('all', `&category=${music}`), []);
  assert.deepEqual(await tab('all', '&enabled=disabled'), ['Indian Independence']);
  assert.deepEqual(await tab('all', '&q=nagasaki'), ['Hiroshima and Nagasaki']);
  assert.deepEqual(await tab('all', '&dateField=eventDate&from=1947-01-01&to=1947-12-31'), ['Indian Independence']);

  const sorted = await as.get('/api/admin/knowledge/articles?view=all&sort=title&limit=2');
  assert.deepEqual(sorted.data.map((a: any) => a.title), ['Hiroshima and Nagasaki', 'Indian Independence']);
  assert.deepEqual(sorted.meta, { page: 1, limit: 2, total: 3, totalPages: 2 });
  assert.equal(sorted.data[0].content, undefined, 'list rows never carry the article body');

  assert.equal((await as.get('/api/admin/knowledge/articles?view=bogus')).status, 400);
});

test('a category with articles cannot be deleted; an empty one can', async () => {
  assert.equal((await as.delete(`/api/admin/knowledge/categories/${history}`)).status, 409);
  assert.equal((await as.delete(`/api/admin/knowledge/categories/${music}`)).status, 200);
});

test('image suggestions come from the provider; only its own image host can be imported from', async () => {
  setImageSearchProvider({
    name: 'Fake Commons',
    imageHosts: ['upload.wikimedia.org'],
    search: async (q, limit) =>
      Array.from({ length: Math.min(limit, 3) }, (_, i) => ({
        id: `f-${i}`,
        title: `${q} ${i}`,
        thumbnailUrl: `https://upload.wikimedia.org/t${i}.jpg`,
        imageUrl: `https://upload.wikimedia.org/i${i}.jpg`,
        width: 1600,
        height: 900,
        author: 'Someone',
        license: 'CC BY-SA 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
        sourceUrl: `https://commons.wikimedia.org/wiki/File:${i}.jpg`,
        provider: 'Fake Commons',
      })),
  });
  try {
    const res = await as.get('/api/admin/knowledge/image-suggestions?q=World%20War%20II&limit=2');
    assert.equal(res.status, 200);
    assert.equal(res.data.provider, 'Fake Commons');
    assert.equal(res.data.results.length, 2);
    assert.equal(res.data.results[0].license, 'CC BY-SA 4.0');
    assert.equal((await as.get('/api/admin/knowledge/image-suggestions?q=a')).status, 400, 'too short to search');

    for (const url of ['https://example.com/x.jpg', 'http://upload.wikimedia.org/x.jpg', 'https://upload.wikimedia.org.evil.com/x.jpg', 'https://user@upload.wikimedia.org/x.jpg', 'file:///etc/passwd']) {
      const imported = await as.post('/api/admin/knowledge/images/import', { url });
      assert.equal(imported.status, 400, `${url} is refused`);
    }
    // Only an image answer is accepted from the allowed host (no network: a fake fetch).
    const fakeFetch = (async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
    await assert.rejects(downloadSuggestedImage('https://upload.wikimedia.org/x.jpg', fakeFetch), /not a picture/);
    // Commons hands out resized copies from thumb.wikimedia.org: those must import too.
    const commons = new WikimediaCommonsProvider();
    assert.ok(commons.imageHosts.includes('thumb.wikimedia.org'));
    assert.ok(commons.imageHosts.includes('upload.wikimedia.org'));
    assert.ok(!commons.imageHosts.some((h) => !h.endsWith('.wikimedia.org')), 'only Wikimedia hosts');

    // A provider failure is a clear 503, not a crash.
    setImageSearchProvider({ name: 'Down', imageHosts: [], search: async () => Promise.reject(new Error('offline')) });
    const down = await as.get('/api/admin/knowledge/image-suggestions?q=war');
    assert.equal(down.status, 503);
    assert.equal(down.error?.code, 'IMAGE_SEARCH_UNAVAILABLE');
  } finally {
    setImageSearchProvider(new WikimediaCommonsProvider());
  }
});

test('undated articles sort last, a blank table header keeps its place, archived ones are counted, date filters follow the admin timezone', async () => {
  const cat = (await as.post('/api/admin/knowledge/categories', { name: 'Sorting check' })).data.id as string;
  await as.post('/api/admin/knowledge/articles', { title: 'Dated', category: cat, status: 'draft', eventDate: '1900-01-01' });
  const undated = await as.post('/api/admin/knowledge/articles', { title: 'Undated', category: cat, status: 'draft' });
  for (const sort of ['eventDate', 'eventDateDesc']) {
    const list = await as.get(`/api/admin/knowledge/articles?category=${cat}&sort=${sort}`);
    assert.deepEqual(
      list.data.map((a: { title: string }) => a.title),
      ['Dated', 'Undated'],
      `${sort}: an article without a date comes after the dated ones`,
    );
  }

  const table = await as.post('/api/admin/knowledge/articles', { title: 'Table', category: cat, status: 'draft', content: [{ type: 'table', rows: [['', ''], ['a', 'b'], ['', '']] }] });
  assert.deepEqual(table.data.content[0].rows, [['', ''], ['a', 'b']], 'the empty header row is kept, the empty last row dropped');

  await as.post(`/api/admin/knowledge/articles/${undated.data.id}/archive`);
  const category = (await as.get('/api/admin/knowledge/categories')).data.find((c: { id: string }) => c.id === cat);
  assert.equal(category.archived, 1, 'archived articles are counted, so the delete button knows the category is not empty');

  // "Today" for an admin at UTC+14 (getTimezoneOffset -840) — usually a different UTC day.
  const day = new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);
  const local = await as.get(`/api/admin/knowledge/articles?category=${cat}&dateField=updatedAt&from=${day}&to=${day}&tz=-840`);
  assert.ok(local.data.some((a: { title: string }) => a.title === 'Dated'), 'an article edited just now is in the admin’s today');
  assert.equal((await as.get(`/api/admin/knowledge/articles?tz=9999`)).status, 400, 'an impossible offset is refused');
});
