/**
 * Knowledge Hub (Admin → Knowledge Hub, read at /knowledge): administrators manage categories and
 * articles through draft → published → draft / archived → draft → Trash → restored or deleted, switch articles and
 * categories on and off, feature them, and get picture suggestions. Readers (signed in, 18 and over) only ever see articles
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
import { excerptOf, KnowledgeArticle, plainText } from '../src/models/KnowledgeArticle';
import { ActivityLog } from '../src/models/ActivityLog';
import { flushBackgroundTasks } from '../src/services/backgroundTasks';
import { describeArticle, unsupportedFacts } from '../src/services/knowledge/describe';
import { translateText, translateToHindi } from '../src/services/knowledge/translate';
import { checkedDates, findDates } from '../src/services/knowledge/eventDates';
import { coverage, downloadSuggestedImage, FallbackImageProvider, keywords, OpenverseProvider, setImageSearchProvider, suggestImages, WikimediaCommonsProvider } from '../src/services/knowledge/imageSearch';
import { CombinedProvider, GazetteerProvider, PhotonProvider, setLocationSearchProvider } from '../src/services/knowledge/locationSearch';
import { fromHinglish, matchesTitle, setTitleSearchProvider, suggestTitles, WikipediaTitleProvider } from '../src/services/knowledge/titleSearch';
import { loadPublicHindi } from '../src/controllers/knowledgeController';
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

/** Reads the hub as its readers do: signed in, 18 or over. */
const read = (path: string) => call('GET', path, undefined, member);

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
    { name: 'Ella', age: 30, email: 'ella@example.com', role: 'user', passwordHash },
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
    ['POST', '/api/admin/knowledge/description'],
    ['POST', '/api/admin/knowledge/dates'],
    ['POST', '/api/admin/knowledge/translation'],
    ['GET', '/api/admin/knowledge/page'],
  ] as const) {
    assert.equal((await call(method, path, method === 'POST' ? {} : undefined, member)).status, 403, `${method} ${path} as a normal account`);
    assert.equal((await call(method, path, method === 'POST' ? {} : undefined)).status, 401, `${method} ${path} signed out`);
  }
});

test('categories: suggested set, create, duplicate names refused, list with counts', async () => {
  const suggested = await as.post('/api/admin/knowledge/categories/suggested');
  assert.equal(suggested.status, 201);
  assert.ok(suggested.data.created.includes('Wars & Battles') && suggested.data.created.includes('Scientists'));
  const suggestedCount = suggested.data.created.length;
  assert.deepEqual((await as.post('/api/admin/knowledge/categories/suggested')).data.created, [], 'running it again adds nothing');

  await as.post('/api/admin/knowledge/categories', { name: 'History' });
  await as.post('/api/admin/knowledge/categories', { name: 'Music' });
  assert.equal((await as.post('/api/admin/knowledge/categories', { name: 'history' })).status, 409, 'names are unique, case ignored');
  const created = await as.post('/api/admin/knowledge/categories', { name: 'Sports', description: 'Games and records' });
  assert.equal(created.status, 201);
  assert.equal(created.data.slug, 'sports');

  const list = await as.get('/api/admin/knowledge/categories');
  assert.equal(list.status, 200);
  assert.equal(list.data.length, suggestedCount + 3);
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
  const draft = await as.post('/api/admin/knowledge/articles', { ...article(history), content: [], eventDate: null, eventDateLabel: '' });
  assert.equal(draft.status, 201);
  ww2 = draft.data.id;

  const refused = await as.post(`/api/admin/knowledge/articles/${ww2}/publish`);
  assert.equal(refused.status, 400);
  assert.equal(refused.error?.code, 'ARTICLE_INCOMPLETE');
  assert.deepEqual(
    refused.error?.details.map((d: any) => d.path),
    ['content'],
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

  // Nothing deletes an article directly: it goes to Trash first.
  assert.equal((await as.delete(`/api/admin/knowledge/articles/${ww2}`, { confirm: 'DELETE' })).status, 404, 'no direct delete');
  assert.equal((await as.post('/api/admin/trash/delete', { items: [{ kind: 'knowledge', id: ww2 }], confirm: 'DELETE' })).data.done, 0, 'not in Trash yet');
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
  const ref = { kind: 'knowledge', id: doomed.data.id };
  assert.equal((await as.post('/api/admin/trash', ref)).status, 200);
  assert.equal((await as.post('/api/admin/trash/delete', { items: [ref], confirm: 'yes' })).status, 400, 'DELETE must be typed');
  assert.equal((await as.post('/api/admin/trash/delete', { items: [ref], confirm: 'DELETE' })).data.done, 1);
  assert.equal(await KnowledgeArticle.countDocuments({ _id: doomed.data.id }), 0);

  const actions = (await ActivityLog.find({ action: /^knowledge_article_/ })).map((l) => l.action);
  for (const a of ['knowledge_article_created', 'knowledge_article_published', 'knowledge_article_unpublished', 'knowledge_article_archived', 'knowledge_article_restored', 'knowledge_article_trashed', 'knowledge_article_deleted']) {
    assert.ok(actions.includes(a as never), `${a} is audited`);
  }
});

test('visitors see only published + enabled articles in enabled categories, by every route', async () => {
  const draft = await as.post('/api/admin/knowledge/articles', article(history, { title: 'Hiroshima and Nagasaki', shortDescription: 'August 1945.' }));
  const visible = async () => (await read('/api/content/knowledge')).data.articles.map((a: any) => a.title).sort();

  assert.deepEqual(await visible(), ['Indian Independence', 'World War II']);
  assert.equal((await read(`/api/content/knowledge/articles/${draft.data.slug}`)).status, 404, 'a draft has no public address');

  // Disabled: gone from the list and from its own address; the admin still reads it.
  const ww2Slug = (await as.get(`/api/admin/knowledge/articles/${ww2}`)).data.slug;
  assert.equal((await read(`/api/content/knowledge/articles/${ww2Slug}`)).status, 200);
  assert.equal((await as.patch(`/api/admin/knowledge/articles/${ww2}/enabled`, { isEnabled: false })).data.isEnabled, false);
  assert.deepEqual(await visible(), ['Indian Independence']);
  assert.equal((await read(`/api/content/knowledge/articles/${ww2Slug}`)).status, 404);
  await assert.rejects(publicContent.article(ww2Slug), (err: any) => err.statusCode === 404, 'the in-process reader agrees');
  assert.equal((await as.get(`/api/admin/knowledge/articles/${ww2}`)).status, 200);
  await as.patch(`/api/admin/knowledge/articles/${ww2}/enabled`, { isEnabled: true });

  // A disabled category hides everything in it.
  await as.patch(`/api/admin/knowledge/categories/${history}`, { isEnabled: false });
  assert.deepEqual(await visible(), []);
  assert.equal((await read(`/api/content/knowledge/articles/${ww2Slug}`)).status, 404);
  await as.patch(`/api/admin/knowledge/categories/${history}`, { isEnabled: true });

  // The detail page: content, timeline, facts, related (shared tag / same category), no author ids.
  const detail = await read(`/api/content/knowledge/articles/${ww2Slug}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.article.timeline.length, 2);
  assert.equal(detail.data.article.category.slug, 'history');
  assert.deepEqual(detail.data.related.map((r: any) => r.title), ['Indian Independence']);
  assert.doesNotMatch(JSON.stringify(detail.data), /createdBy|updatedBy|"id"/);

  // Search: title, people, tags, place and category name; category filter; unknown category is empty.
  const search = async (q: string) => (await read(`/api/content/knowledge?q=${encodeURIComponent(q)}`)).data.articles.length;
  assert.equal(await search('churchill'), 2);
  assert.equal(await search('independence'), 1);
  assert.equal(await search('history'), 2, 'by category name');
  assert.equal(await search('(['), 0, 'regex characters are searched literally');
  assert.equal((await read('/api/content/knowledge?category=music')).data.articles.length, 0);
  assert.equal((await read('/api/content/knowledge?category=history&sort=oldest-event')).data.articles[0].title, 'World War II');
  assert.equal((await read('/api/content/knowledge?page=abc&utm_source=x')).status, 200, 'odd query values fall back to defaults');
});

test('featured: only public ones appear, archived ones are refused, archiving clears it', async () => {
  const f = await as.patch(`/api/admin/knowledge/articles/${ww2}/featured`, { featured: true });
  assert.equal(f.status, 200);
  assert.equal(f.data.featured, true);
  assert.deepEqual((await read('/api/content/knowledge')).data.featured.map((a: any) => a.title), ['World War II']);

  await as.patch(`/api/admin/knowledge/articles/${ww2}/enabled`, { isEnabled: false });
  assert.deepEqual((await read('/api/content/knowledge')).data.featured, [], 'disabled is never featured publicly');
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
  assert.deepEqual(await tab('draft'), ['Hiroshima and Nagasaki', 'Indian Independence'], 'a draft is under Drafts even when switched off');
  assert.deepEqual(await tab('disabled'), [], 'each article is on one tab, so they add up to All');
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

test('Trash: a deleted article leaves every list and its address, keeps its data, and comes back as it was', async () => {
  const cat = (await as.post('/api/admin/knowledge/categories', { name: 'Trash check' })).data.id as string;
  const made = await as.post('/api/admin/knowledge/articles', article(cat, { title: 'Trash me', status: 'published' }));
  const id = made.data.id as string;
  const ref = { kind: 'knowledge', id };
  const open = () => read(`/api/content/knowledge/articles/${made.data.slug}`);
  const listed = async (view: string) => (await as.get(`/api/admin/knowledge/articles?view=${view}&category=${cat}`)).data.length;
  const before = (await as.get('/api/admin/knowledge/stats')).data;
  assert.equal((await open()).status, 200);

  assert.equal((await call('POST', '/api/admin/trash', ref, member)).status, 403, 'a normal account cannot delete');
  assert.equal((await as.post('/api/admin/trash', ref)).data.code, 'TRASHED');
  assert.equal((await open()).status, 404);
  for (const view of ['all', 'published', 'archived']) assert.equal(await listed(view), 0, `not under ${view}`);
  assert.equal((await as.get('/api/admin/knowledge/stats')).data.total, before.total - 1);
  assert.equal((await as.get(`/api/admin/knowledge/articles/${id}`)).status, 404, 'not editable while in Trash');
  assert.equal((await as.patch(`/api/admin/knowledge/articles/${id}`, article(cat))).status, 404);
  assert.equal((await as.delete(`/api/admin/knowledge/categories/${cat}`)).status, 409, 'its category is kept for it');
  const trash = await as.get('/api/admin/trash?type=knowledge');
  assert.deepEqual(trash.data.items.map((i: any) => [i.title, i.location, i.by]), [['Trash me', 'Knowledge Hub', 'Root']]);
  assert.equal(trash.data.counts.knowledge, 1);

  assert.equal((await as.post('/api/admin/trash/restore', { items: [ref] })).data.done, 1);
  const back = (await as.get(`/api/admin/knowledge/articles/${id}`)).data;
  assert.equal(back.status, 'published');
  assert.equal(back.archivedAt, null);
  assert.equal(back.timeline.length, 2, 'nothing was lost');
  assert.equal((await open()).status, 200);

  // The admin panel's Archive holds archived articles too; from there → Trash → back as a draft.
  await as.post(`/api/admin/knowledge/articles/${id}/archive`);
  assert.ok((await as.get('/api/admin/archive?type=knowledge')).data.items.some((i: any) => i.id === id));
  assert.equal((await as.post('/api/admin/archive/trash', { items: [ref] })).data.done, 1);
  assert.equal(await listed('archived'), 0);
  await as.post('/api/admin/trash/restore', { items: [ref] });
  assert.equal((await as.get(`/api/admin/knowledge/articles/${id}`)).data.status, 'draft');
  // Archive → restore through the global page keeps the article's own status in step.
  await as.post('/api/admin/archive', ref);
  assert.equal((await as.get(`/api/admin/knowledge/articles/${id}`)).data.status, 'archived');
  await as.post('/api/admin/archive/restore', { items: [ref] });
  assert.equal((await as.get(`/api/admin/knowledge/articles/${id}`)).data.status, 'draft');
});

test('dates: the end date is optional, never before the start, and a long event is found by any of its years', async () => {
  const cat = (await as.post('/api/admin/knowledge/categories', { name: 'Date check' })).data.id as string;
  const make = (extra: Record<string, unknown>) => as.post('/api/admin/knowledge/articles', article(cat, { eventDateLabel: '', ...extra }));
  assert.equal((await make({ eventDate: '1945-09-02', endDate: '1939-09-01' })).error?.details[0].path, 'endDate');
  assert.equal((await make({ eventDate: null, endDate: '1939-09-01' })).status, 400, 'an end needs a start');
  const war = await make({ title: 'Long', eventDate: '1939-09-01', endDate: '1945-09-02', status: 'published' });
  const dayOnly = await make({ title: 'One day', eventDate: '1945-08-06', status: 'published' });
  assert.equal(war.data.endDate.slice(0, 10), '1945-09-02');
  assert.equal(dayOnly.data.endDate, null);
  const pub = (await read(`/api/content/knowledge/articles/${war.data.slug}`)).data.article;
  assert.deepEqual([pub.eventDate.slice(0, 10), pub.endDate.slice(0, 10)], ['1939-09-01', '1945-09-02']);
  const between = async (from: string, to: string) =>
    (await as.get(`/api/admin/knowledge/articles?category=${cat}&dateField=eventDate&from=${from}&to=${to}`)).data.map((a: any) => a.title).sort();
  assert.deepEqual(await between('1941-01-01', '1941-12-31'), ['Long']);
  assert.deepEqual(await between('1945-01-01', '1945-12-31'), ['Long', 'One day']);
  assert.deepEqual(await between('1950-01-01', '1950-12-31'), []);
});

test('one save edits the article and its visibility; the card text follows the description', async () => {
  const cat = (await as.post('/api/admin/knowledge/categories', { name: 'Save check' })).data.id as string;
  const plain = (extra = {}) => article(cat, { title: 'Card text', shortDescription: '', ...extra });
  const made = await as.post('/api/admin/knowledge/articles', plain());
  const id = made.data.id as string;
  assert.equal(made.data.excerpt, 'The war began on 1 September 1939.', 'headings and markers are left out');
  const up = await as.patch(`/api/admin/knowledge/articles/${id}`, { ...plain({ content: [paragraph('A new *opening*.')] }), status: 'published' });
  assert.equal(up.data.status, 'published');
  assert.ok(up.data.publishedAt);
  const cards = (await read('/api/content/knowledge?category=save-check')).data.articles;
  assert.equal(cards[0].shortDescription, 'A new opening.');
  await KnowledgeArticle.updateOne({ slug: made.data.slug }, { $set: { shortDescription: 'An old summary' } });
  assert.equal((await read('/api/content/knowledge?category=save-check')).data.articles[0].shortDescription, 'A new opening.', 'the description comes first');
  await KnowledgeArticle.updateOne({ slug: made.data.slug }, { $set: { shortDescription: '' } });
  const down = await as.patch(`/api/admin/knowledge/articles/${id}`, { ...plain(), status: 'draft' });
  assert.equal(down.data.status, 'draft');
  assert.equal((await as.patch(`/api/admin/knowledge/articles/${id}`, { ...plain({ content: [] }), status: 'published' })).status, 400);
  await as.post(`/api/admin/knowledge/articles/${id}/archive`);
  assert.equal((await as.patch(`/api/admin/knowledge/articles/${id}`, { ...plain(), status: 'published' })).status, 409, 'restore first');

  assert.equal(plainText('***Both*** **a *b* c** [x](https://y.z) 2 \\* 3'), 'Both a b c x 2 * 3');
  const long = excerptOf([{ type: 'paragraph', text: 'word '.repeat(100), items: [] }]);
  assert.ok(long.length <= 241 && long.endsWith('word…'));
});

test('generated description: only from a source, and never with a date or figure the source lacks', async () => {
  const source = 'The Battle of Plassey was fought on 23 June 1757 between the East India Company and the Nawab of Bengal. About 50,000 men stood against 3,000. '.repeat(3);
  assert.deepEqual(unsupportedFacts('On 23 June 1757, 50000 men', source), []);
  assert.deepEqual(unsupportedFacts('On June 24, 1758', source), ['1758', '24 june']);
  assert.deepEqual(unsupportedFacts('२३ जून १७५७', source), []);
  assert.deepEqual(unsupportedFacts('23 June', '{{Start date|1757|6|23}}'), []);
  assert.deepEqual(unsupportedFacts('1,00,000 people and 24 June', '100,000 people, 23–24 June'), []);

  const wiki = (async (input: string) => {
    const url = new URL(input);
    const known = url.searchParams.get('titles') === 'Battle of Plassey';
    return new Response(JSON.stringify({ query: { pages: url.searchParams.get('generator') ? [{ title: 'Battle of Buxar', index: 1 }] : [known ? { title: 'Battle of Plassey', extract: source, fullurl: 'https://en.wikipedia.org/wiki/Battle_of_Plassey' } : { title: 'x', missing: true }] } }));
  }) as unknown as typeof fetch;
  const prompts: string[] = [];
  const ai = (...texts: string[]) => ({
    name: 'gemini' as const,
    model: 'fake',
    json: async (req: { prompt: string }) => (prompts.push(req.prompt), { blocks: [{ type: 'paragraph', text: texts.length > 1 ? texts.shift()! : texts[0], items: [] }, { type: 'heading', text: 'Empty', items: [] }], unrelatedImages: [2, 9], sourceFits: true, articles: [] }),
  });
  const pictures = [{ alt: 'Battle of Plassey', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Clive_at_Plassey.jpg' }, { alt: 'Cows', sourceUrl: '' }];
  const made = await describeArticle({ title: 'Battle of Plassey', pictures }, undefined, { ai: ai('It began in 1760.', '**It** was fought on 23 June 1757.'), fetchImpl: wiki });
  assert.deepEqual(made.blocks, [{ type: 'paragraph', text: 'It was fought on 23 June 1757.', items: [] }], 'rewritten once, plain, no empty section');
  assert.match(prompts[0], /Clive at Plassey/);
  assert.match(prompts[1], /1760/);
  assert.deepEqual(made.unrelatedImages, [1]);
  assert.equal(made.source?.url, 'https://en.wikipedia.org/wiki/Battle_of_Plassey');
  await assert.rejects(describeArticle({ title: 'Battle of Plassey', pictures: [] }, undefined, { ai: ai('In 1760.'), fetchImpl: wiki }), { code: 'UNVERIFIED' });
  assert.deepEqual(unsupportedFacts('18 जून 1576', 'fought on 18 June 1576'), []);
  assert.deepEqual(unsupportedFacts('21 जून 1576', 'fought on 18 June 1576'), ['21 june']);
  const partly = await describeArticle({ title: 'Battle of Plassey', pictures: [] }, undefined, { ai: ai('It was in 1757. It ended in 1760.'), fetchImpl: wiki });
  assert.equal(partly.blocks[0].text, 'It was in 1757.', 'a sentence that stays wrong is dropped');

  // A title worded differently: the AI names the article, which must exist.
  const naming = (articles: string[], text: string) => ({ name: 'gemini' as const, model: 'fake', json: async (req: { name: string }) => (req.name === 'article_names' ? { articles } : { blocks: text ? [{ type: 'paragraph', text, items: [] }] : [], unrelatedImages: [], sourceFits: true }) });
  const hinglish = await describeArticle({ title: 'Plassey ka yuddh', pictures: [] }, undefined, { ai: naming(['Made up', 'Battle of Plassey'], 'यह 23 जून 1757 को हुआ।'), fetchImpl: wiki });
  assert.equal(hinglish.source?.title, 'Battle of Plassey');
  // No article at all: written, but marked as unchecked. Nothing recognisable: refused.
  assert.equal((await describeArticle({ title: 'Battle of Nowhere', pictures: [] }, undefined, { ai: naming([], 'Some text.'), fetchImpl: wiki })).source, null);
  await assert.rejects(describeArticle({ title: 'asdf qwer', pictures: [] }, undefined, { ai: naming([], ''), fetchImpl: wiki }), { code: 'NO_SOURCE' });
  assert.deepEqual(fromHinglish(['haldighati', 'ka', 'yuddh']), ['haldighati', 'battle']);
  assert.deepEqual(fromHinglish(['dusra', 'vishwa', 'yuddh']), ['dusra', 'world', 'war']);
  const overloaded = { name: 'gemini' as const, model: 'busy', json: async () => Promise.reject(new Error('503')) };
  assert.equal((await describeArticle({ title: 'Battle of Plassey', pictures: [] }, undefined, { ai: [overloaded, ai('In 1757.')], fetchImpl: wiki })).blocks[0].text, 'In 1757.', 'the spare model answers');
  await assert.rejects(describeArticle({ title: 'Battle of Plassey', pictures: [] }, undefined, { ai: null }), { code: 'NOT_CONFIGURED' });

  assert.equal((await as.post('/api/admin/knowledge/description', { title: 'a' })).status, 400);
});

test('Hindi: translated block by block, figures and links kept, stored beside the original and shown to visitors', async () => {
  const full = (fields: Record<string, unknown>) => ({ type: 'paragraph' as const, text: '', level: 2, ordered: false, items: [] as string[], cite: '', url: '', alt: '', caption: '', rows: [] as string[][], ...fields });
  type Entry = { id: number; text: string };
  const ai = (...rounds: Array<(e: Entry) => string | null>) => ({
    name: 'gemini' as const,
    model: 'fake',
    json: async ({ prompt }: { prompt: string }) => {
      const given = JSON.parse(prompt.split('\n')[1]) as Entry[];
      const say = rounds.length > 1 ? rounds.shift()! : rounds[0];
      return { texts: given.map((e) => ({ id: e.id, text: say(e) })).filter((e) => e.text !== null) };
    },
  });
  const original = [
    full({ type: 'heading', text: 'War', level: 3 }),
    full({ text: 'It began in 1939. See [this](https://a.org/x).' }),
    full({ type: 'list', ordered: true, items: ['One', '1945'] }),
    full({ type: 'image', url: '/api/content/images/' + 'a'.repeat(32) + '.webp', caption: 'Map' }),
  ];
  const good = (e: Entry) => `हिंदी ${e.text}`;
  const done = await translateToHindi(original, undefined, { ai: ai((e) => (e.id === 2 ? 'यह 1940 में शुरू हुआ।' : good(e)), good) });
  assert.deepEqual(done.differences, [], 'a wrong year is translated again');
  assert.equal(done.content[1].text, 'हिंदी It began in 1939. See [this](https://a.org/x).');
  assert.deepEqual([done.content[0].level, done.content[2].ordered, done.content[2].items, done.content[3].url, done.content[3].caption], [3, true, ['हिंदी One', '1945'], original[3].url, 'हिंदी Map']);
  assert.equal(original[0].text, 'War', 'the original is untouched');
  const off = await translateToHindi(original, undefined, { ai: ai((e) => (e.id === 2 ? '1940 [यह](https://evil.example)' : good(e))) });
  assert.deepEqual(off.differences.sort(), ['1939', '1940'], 'what stays different is reported');
  assert.equal(off.content[1].text, '1940 यह', 'a changed link is dropped');
  await assert.rejects(translateToHindi(original, undefined, { ai: ai((e) => (e.id === 1 ? null : good(e))) }), { code: 'AI_FAILED' });
  await assert.rejects(translateToHindi([full({ text: '1945' })], undefined, { ai: ai(good) }), { code: 'NOT_TRANSLATABLE' });
  await assert.rejects(translateToHindi(original, undefined, { ai: null }), { code: 'NOT_CONFIGURED' });
  const long = Array.from({ length: 40 }, (_, i) => full({ text: `${'word '.repeat(100)}${1000 + i}` }));
  assert.deepEqual((await translateToHindi(long, undefined, { ai: ai(good) })).content.map((b) => b.text.slice(-4)), long.map((b) => b.text.slice(-4)), 'parts keep their order');
  assert.equal((await as.post('/api/admin/knowledge/translation', { content: [] })).status, 400);

  const cat = (await as.post('/api/admin/knowledge/categories', { name: 'Bilingual' })).data.id;
  const made = await as.post('/api/admin/knowledge/articles', article(cat, { title: 'Two languages', contentHi: [paragraph('युद्ध <b>1939</b> में शुरू हुआ।')], status: 'published' }));
  assert.equal(made.data.contentHi[0].text, 'युद्ध 1939 में शुरू हुआ।');
  const live = async () => (await read(`/api/content/knowledge/articles/${made.data.slug}`)).data.article;
  assert.equal((await live()).contentHi[0].text, 'युद्ध 1939 में शुरू हुआ।');
  assert.equal((await read(`/api/content/knowledge?q=${encodeURIComponent('युद्ध')}`)).data.articles[0].contentHi, undefined, 'found by its Hindi text; lists carry no body');
  await as.patch(`/api/admin/knowledge/articles/${made.data.id}`, article(cat, { title: 'Two languages' }));
  assert.equal((await live()).contentHi.length, 1, 'a save that does not mention it keeps it');
  await as.patch(`/api/admin/knowledge/articles/${made.data.id}`, article(cat, { title: 'Two languages', contentHi: [] }));
  assert.deepEqual((await live()).contentHi, [], 'emptied: removed');
});

test('a plain description to Hindi or English: lines kept, figures checked, administrators only', async () => {
  const asked: string[] = [];
  const ai = (answer: (text: string) => string) => ({
    name: 'gemini' as const,
    model: 'fake',
    json: async ({ system, prompt }: { system: string; prompt: string }) => {
      asked.push(system);
      return { texts: (JSON.parse(prompt.split('\n')[1]) as Array<{ id: number; text: string }>).map((t) => ({ id: t.id, text: answer(t.text) })) };
    },
  });
  const hindi = await translateText('Numbers to 100\n\n- shapes', 'hi', undefined, { ai: ai((t) => `हिंदी ${t}`) });
  assert.deepEqual(hindi, { text: 'हिंदी Numbers to 100\n\nहिंदी - shapes', differences: [] });
  const english = await translateText('१९४७ में', 'en', undefined, { ai: ai(() => 'In 1947') });
  assert.deepEqual(english, { text: 'In 1947', differences: [] }, 'Devanagari digits are the same figure');
  assert.match(asked[0], /into Hindi/);
  assert.match(asked.at(-1)!, /into English/);
  await assert.rejects(translateText('123', 'hi', undefined, { ai: ai((t) => t) }), { code: 'NOT_TRANSLATABLE' });

  const send = (body: unknown, cookie?: string) => call('POST', '/api/admin/translation', body, cookie);
  assert.equal((await send({ text: 'Hello', to: 'hi' })).status, 401);
  assert.equal((await send({ text: 'Hello', to: 'hi' }, member)).status, 403);
  assert.equal((await send({ text: '  ', to: 'hi' }, admin)).status, 400);
  assert.equal((await send({ text: 'Hello', to: 'fr' }, admin)).status, 400);
});

test('Hindi for readers: made once for a published article without it, kept, never over an administrator’s', async () => {
  const cat = (await as.post('/api/admin/knowledge/categories', { name: 'On request' })).data.id;
  const made = (await as.post('/api/admin/knowledge/articles', article(cat, { title: 'Asked in Hindi' }))).data;
  let asked = 0;
  const translate = async (blocks: any[]) => (asked++, await new Promise((r) => setTimeout(r, 30)), { content: blocks.map((b) => ({ ...b, text: 'हिंदी' })), differences: [] });
  await assert.rejects(loadPublicHindi(made.slug, translate), { statusCode: 404 }, 'a draft is not translated for anyone');
  assert.equal((await call('POST', `/api/content/knowledge/articles/${made.slug}/hindi`, undefined, member)).status, 404);
  await as.post(`/api/admin/knowledge/articles/${made.id}/publish`);
  const before = await KnowledgeArticle.findById(made.id);

  await assert.rejects(loadPublicHindi(made.slug, async () => Promise.reject(new Error('busy'))));
  await assert.rejects(loadPublicHindi(made.slug, translate), { code: 'AI_FAILED' }, 'rests after a failure');
  assert.equal(asked, 0);
  await as.patch(`/api/admin/knowledge/articles/${made.id}`, article(cat, { title: 'Asked in Hindi', content: [paragraph('A changed text.')] }));
  const saved = await KnowledgeArticle.findById(made.id);
  assert.notEqual(saved!.updatedAt.getTime(), before!.updatedAt.getTime());

  const both = await Promise.all([loadPublicHindi(made.slug, translate), loadPublicHindi(made.slug, translate)]);
  assert.deepEqual([asked, both[0][0].text, both[1][0].text], [1, 'हिंदी', 'हिंदी'], 'two readers at once: one translation');
  const after = await KnowledgeArticle.findById(made.id);
  assert.equal(after!.contentHi[0].text, 'हिंदी');
  assert.equal(after!.updatedAt.getTime(), saved!.updatedAt.getTime(), 'not an edit');
  const read = await call('POST', `/api/content/knowledge/articles/${made.slug}/hindi`, undefined, member);
  assert.deepEqual([read.status, read.data.content[0].text, asked], [200, 'हिंदी', 1], 'kept for the next reader');

  await as.patch(`/api/admin/knowledge/articles/${made.id}`, article(cat, { title: 'Asked in Hindi', contentHi: [] }));
  await loadPublicHindi(made.slug, async (b) => (await as.patch(`/api/admin/knowledge/articles/${made.id}`, article(cat, { title: 'Asked in Hindi', contentHi: [paragraph('अपना')] })), translate(b)));
  assert.equal((await KnowledgeArticle.findById(made.id))!.contentHi[0].text, 'अपना');
});

test('dates from the title: only as precise as the source, never one it lacks; and an article needs none', async () => {
  const dates = (start: string, end: string, text: string, words = '') => {
    const d = checkedDates({ start, end, words }, text);
    return d && [d.eventDate, d.endDate, d.eventDateLabel];
  };
  const war = 'It lasted from 1 September 1939 to 2 September 1945.';
  assert.deepEqual(dates('1939-09-01', '1945-09-02', war), ['1939-09-01', '1945-09-02', '']);
  assert.deepEqual(dates('1576-06-18', '1576-06-18', '{{Start date|1576|6|18}}'), ['1576-06-18', '', ''], 'one day has no end');
  assert.deepEqual(dates('1576-06-21', '', 'on 18 June 1576'), ['', '', '1576'], 'a day it does not state is dropped');
  assert.deepEqual(dates('1556-02-14', '1605', 'from 14 February 1556 to 1605'), ['', '', '14 February 1556 – 1605']);
  assert.deepEqual(dates('1919-04', '', 'in April 1919'), ['', '', 'April 1919']);
  assert.deepEqual(dates('', '', 'c. 300 BCE', 'c. 300 BCE'), ['', '', 'c. 300 BCE']);
  assert.deepEqual(dates('c. 321 BCE', '185 BCE', '321 to 185 BCE'), ['', '', 'c. 321 BCE – 185 BCE']);
  assert.equal(dates('1939-09-01', '1950', war), null, 'an end that is not in the source');
  assert.equal(dates('1945-09-02', '1939-09-01', war), null, 'the wrong way round');
  assert.equal(dates('1939-02-31', '', war), null);
  assert.equal(dates('', '', war), null);

  const wiki = (async (input: string) => {
    const known = new URL(input).searchParams.get('titles') === 'World War II';
    return new Response(JSON.stringify({ query: { pages: known ? [{ title: 'World War II', extract: war.repeat(6), fullurl: 'https://en.wikipedia.org/wiki/World_War_II' }] : [{ title: 'x', missing: true }] } }));
  }) as unknown as typeof fetch;
  const ai = { name: 'gemini' as const, model: 'fake', json: async (req: { name: string }) => (req.name === 'article_names' ? { articles: [] } : { start: '1939-09-01', end: '1945-09-02' }) };
  assert.deepEqual(await findDates({ title: 'World War II', description: '' }, undefined, { ai, fetchImpl: wiki }), { eventDate: '1939-09-01', endDate: '1945-09-02', eventDateLabel: '', source: { name: 'Wikipedia', title: 'World War II', url: 'https://en.wikipedia.org/wiki/World_War_II' } });
  assert.equal((await findDates({ title: 'My own words', description: '' }, undefined, { ai, fetchImpl: wiki })).eventDate, '', 'nothing to read it from');
  const own = await findDates({ title: 'My own words', description: war }, undefined, { ai, fetchImpl: wiki });
  assert.deepEqual([own.eventDate, own.source], ['1939-09-01', null], 'from the description');
  assert.equal((await as.post('/api/admin/knowledge/dates', { title: 'a' })).status, 400);

  const category = (await as.post('/api/admin/knowledge/categories', { name: 'Undated' })).data.id as string;
  const undated = await as.post('/api/admin/knowledge/articles', { title: 'No dates', category, content: [{ type: 'paragraph', text: 'Text.' }], status: 'published' });
  assert.equal(undated.status, 201);
  assert.equal((await read(`/api/content/knowledge/articles/${undated.data.slug}`)).data.article.eventDate, null);
});

test('a generated article goes round: saved as a draft, listed under Drafts, published, and shown to visitors as saved', async () => {
  const category = (await as.post('/api/admin/knowledge/categories', { name: 'Round trip' })).data.id as string;
  const credit = { provider: 'Flickr', author: 'A', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', sourceUrl: 'https://www.flickr.com/photos/1/2' };
  const input = {
    title: 'Battle of Haldighati',
    category,
    eventDate: '1576-06-18',
    images: [{ url: `/api/content/images/${'d'.repeat(32)}.webp`, alt: 'Haldighati', credit }],
    content: [{ type: 'paragraph', text: 'Fought on 18 June 1576.' }, { type: 'heading', text: 'Outcome', level: 2 }, { type: 'list', items: ['One', 'Two'] }],
    source: 'Wikipedia — Battle of Haldighati',
    sourceUrl: 'https://en.wikipedia.org/wiki/Battle_of_Haldighati',
  };
  const drafts = async () => (await as.get('/api/admin/knowledge/articles?view=draft')).data.map((a: any) => a.title);
  const made = await as.post('/api/admin/knowledge/articles', { ...input, status: 'draft' });
  assert.equal(made.status, 201);
  assert.ok((await drafts()).includes(input.title));
  assert.equal((await read(`/api/content/knowledge/articles/${made.data.slug}`)).status, 404, 'a draft is not public');
  assert.equal((await as.post(`/api/admin/knowledge/articles/${made.data.id}/publish`)).status, 200);
  assert.ok(!(await drafts()).includes(input.title));
  const shown = (await read(`/api/content/knowledge/articles/${made.data.slug}`)).data.article;
  assert.deepEqual(shown.content.map((b: any) => [b.type, b.text, b.items]), [['paragraph', 'Fought on 18 June 1576.', []], ['heading', 'Outcome', []], ['list', '', ['One', 'Two']]]);
  assert.deepEqual([shown.coverImage, shown.imageCredit, shown.source, shown.sourceUrl], [input.images[0].url, credit, input.source, input.sourceUrl]);
});

test('the public page heading and introduction are set by an administrator; emptied, they go back to the default', async () => {
  const shown = async () => (await read('/api/content/knowledge')).data.page;
  const original = await shown();
  assert.ok(original.heading && original.intro);
  assert.equal((await call('PUT', '/api/admin/knowledge/page', { heading: 'x', intro: '' }, member)).status, 403);
  assert.equal((await call('PUT', '/api/admin/knowledge/page', { heading: 'x'.repeat(121), intro: '' }, admin)).status, 400);
  assert.equal((await call('PUT', '/api/admin/knowledge/page', { heading: '<b>Our</b> history', intro: '' }, admin)).status, 200);
  assert.deepEqual(await shown(), { heading: 'Our history', intro: original.intro });
  assert.equal((await call('PUT', '/api/admin/knowledge/page', { heading: '', intro: '' }, admin)).status, 200);
  assert.deepEqual(await shown(), original);
});

test('image fallback: Openverse answers when Commons is busy or finds little', async () => {
  const image = (title: string, over = {}) => ({ id: title, title, url: `https://live.staticflickr.com/1/${encodeURIComponent(title)}.jpg`, thumbnail: 'https://api.openverse.org/t/', foreign_landing_url: `https://www.flickr.com/${encodeURIComponent(title)}`, creator: 'A', license: 'by-sa', license_version: '2.0', source: 'flickr', width: 1024, height: 768, tags: [], ...over });
  const answer = [image('Human brain'), image('Human brain', { id: 'again' }), image('Brain model'), image('Red flowers'), image('Brain elsewhere', { url: 'https://example.com/brain.jpg' }), image('Tiny brain', { width: 200 })];
  const openverse = new OpenverseProvider((async () => new Response(JSON.stringify({ results: answer }))) as unknown as typeof fetch);
  const busy = new WikimediaCommonsProvider((async () => new Response('', { status: 429 })) as unknown as typeof fetch);
  const found = await new FallbackImageProvider(busy, openverse).search('Human brain', 12);
  assert.deepEqual(found.map((f) => f.title), ['Human brain', 'Brain model']);
  assert.equal(found[0].license, 'CC BY-SA 2.0');
  assert.equal(found[0].provider, 'Flickr');

  // Pictures the first one did find stay in front, and the same file is not offered twice.
  const few = { name: 'Few', imageHosts: [], search: async () => [{ ...found[1], id: 'few' }] };
  assert.deepEqual((await new FallbackImageProvider(few, openverse).search('Human brain', 12)).map((f) => f.id), ['few', 'Human brain'].map((id) => (id === 'few' ? id : `openverse-${id}`)));
  const down = { name: 'Down', imageHosts: [], search: async () => Promise.reject(new Error('offline')) };
  assert.equal((await new FallbackImageProvider(few, down).search('Human brain', 12)).length, 1);
  await assert.rejects(new FallbackImageProvider(down, down).search('Human brain', 12), /offline/);
  // The first answered "nothing": a second that is out of its allowance doesn't turn that into a failure to retry.
  const none = { name: 'None', imageHosts: [], search: async () => [] };
  assert.deepEqual(await new FallbackImageProvider(none, down).search('Batwara 1947', 12), []);

  // A title that means a subject of another name gets that subject's pictures; a plain one doesn't ask.
  try {
    const asked: string[] = [];
    const byName = { name: 'Named', imageHosts: [], search: async (q: string) => (q === 'Partition of India' ? found : q === 'World War II' ? Array.from({ length: 6 }, (_, i) => ({ ...found[0], id: String(i) })) : []) };
    setImageSearchProvider(byName, async (title) => (asked.push(title), ['Partition of India']));
    assert.deepEqual(await suggestImages('Batwara 1947', 12), found);
    assert.equal((await suggestImages('World War II', 12)).length, 6);
    assert.deepEqual(asked, ['Batwara 1947']);
    setImageSearchProvider(byName, async () => Promise.reject(new Error('AI down')));
    assert.deepEqual(await suggestImages('Batwara 1947', 12), []);
  } finally {
    setImageSearchProvider(new WikimediaCommonsProvider());
  }

  // Search is busy, but the article and the category named like the title can still be read.
  const page = (name: string) => ({ pageid: 1, title: `File:${name}`, imageinfo: [{ url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${name}`, width: 2000, height: 1500, mime: 'image/jpeg' }] });
  const noSearch = (files: string[]) =>
    new WikimediaCommonsProvider((async (input: string) => {
      const url = new URL(input);
      if (url.pathname.includes('/media-list/')) return new Response(JSON.stringify({ items: [{ type: 'image', title: 'File:Lead.jpg' }] }));
      const generator = url.searchParams.get('generator');
      if (generator === 'search') return new Response(JSON.stringify({ error: { code: 'cirrussearch-too-busy-error' } }));
      return new Response(JSON.stringify({ query: { pages: (generator ? files.slice(1) : files.slice(0, 1)).map(page) } }));
    }) as unknown as typeof fetch);
  assert.deepEqual((await noSearch(['Lead.jpg', 'Cortex.jpg']).search('Human brain', 12)).map((f) => f.title), ['Lead', 'Cortex']);
  await assert.rejects(noSearch([]).search('Human brain', 12), /too-busy/, 'a failed search is not "no pictures"');

  // A title no picture matches as a whole still gets pictures of its subject.
  const picky = new OpenverseProvider((async (url: string) => new Response(JSON.stringify({ results: new URL(url).searchParams.get('q') === 'brain' ? answer : [] }))) as unknown as typeof fetch);
  assert.equal((await new FallbackImageProvider(busy, picky).search('Brain matures at 25 myth', 12)).length, 2);
});

test('image relevance: the matching Wikipedia article leads, unrelated files are never offered, failures are not "no results"', async () => {
  assert.deepEqual(keywords('Hiroshima and Nagasaki'), ['hiroshima', 'nagasaki']);
  assert.equal(coverage(['india', 'independence'], 'Indian independence movement'), 1);
  assert.equal(coverage(['india'], 'Red Dahlia flowers'), 0);

  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  const info = (name: string, i: number) => ({
    pageid: i + 1,
    title: `File:${name}`,
    imageinfo: [{ url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${i}.jpg?utm_source=x`, thumburl: `https://upload.wikimedia.org/thumb/${i}.jpg/1600px-${i}.jpg`, width: 2000, height: 1500, mime: 'image/jpeg', descriptionurl: `https://commons.wikimedia.org/wiki/File:${i}`, extmetadata: { LicenseShortName: { value: 'CC0' } } }],
  });
  const fake = (async (input: string) => {
    const url = new URL(String(input));
    if (url.pathname.includes('/media-list/')) return json({ items: ['Lead.jpg', 'Red_Fort.jpg', 'Map.svg'].map((t) => ({ type: 'image', title: `File:${t}` })) });
    if (url.host.startsWith('commons') && url.searchParams.get('generator') === 'search') return json({ query: { pages: ['India independence stamp.jpg', 'Red Dahlia flowers.jpg', 'Independence of India 1947.jpg'].map((t, i) => ({ ...info(t, i + 10), index: i })) } });
    if (url.searchParams.get('generator') === 'search') return json({ query: { pages: [{ title: 'Indian independence movement', index: 1, pageimage: 'Lead.jpg' }, { title: 'Dahlia', index: 2, pageimage: 'Dahlia.jpg' }] } });
    return json({ query: { pages: url.searchParams.get('titles')!.split('|').map((t, i) => info(t.replace('File:', ''), i)) } });
  }) as unknown as typeof fetch;
  const found = await new WikimediaCommonsProvider(fake).search('India Independence', 4);
  assert.deepEqual(found.map((f) => f.title).sort(), ['Independence of India 1947', 'India independence stamp', 'Lead', 'Red Fort']);
  assert.equal(found[0].title, 'Lead');
  assert.match(found[0].thumbnailUrl, /\/500px-/);
  assert.match(found[0].thumbnailSrcSet!, /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/a\/ab\/0\.jpg\/330px-0\.jpg 330w, .*500px-0\.jpg 500w, .*960px-0\.jpg 960w$/);

  // A caption that only compares with the subject at its end, and a map, come after a photograph of it; injuries are not offered.
  const pictures = [
    ['Tokyo.jpg', `The firebombing of Tokyo on the night of 9 March 1945 was the single deadliest air raid in history, ${'x '.repeat(20)} more than Hiroshima or Nagasaki`],
    ['Victim burned.jpg', 'Hiroshima, Nagasaki'],
    ['Radius map.jpg', 'Hiroshima, Nagasaki'],
    ['Photograph.jpg', 'Hiroshima and Nagasaki after the bombs'],
  ];
  const war = (async (input: string) => {
    const url = new URL(String(input));
    if (url.pathname.includes('/media-list/')) return json({ items: pictures.map(([t, text]) => ({ type: 'image', title: `File:${t}`, caption: { text } })) });
    if (url.host.startsWith('commons') && url.searchParams.get('generator') === 'search') return json({ query: { pages: [] } });
    // Sharing only "battle" or "war" doesn't make an article a match.
    if (url.searchParams.get('generator') === 'search') return json({ query: { pages: [{ title: 'Hiroshima and Nagasaki', index: 1 }] } });
    return json({ query: { pages: url.searchParams.get('titles')!.split('|').map((t, i) => info(t.replace('File:', ''), i)) } });
  }) as unknown as typeof fetch;
  assert.deepEqual((await new WikimediaCommonsProvider(war).search('Hiroshima and Nagasaki', 4)).map((f) => f.title), ['Photograph', 'Radius map', 'Tokyo']);

  // MediaWiki says "too busy" with a 200.
  const busy = (async () => json({ error: { code: 'cirrussearch-too-busy-error' } })) as unknown as typeof fetch;
  await assert.rejects(new WikimediaCommonsProvider(busy).search('World War II', 4), /too-busy/);
  // "Too many requests" is respected: nothing more is sent until the pause it asked for is over.
  let sent = 0;
  const limited = new WikimediaCommonsProvider((async () => (sent++, new Response('slow down', { status: 429, headers: { 'retry-after': '30' } }))) as unknown as typeof fetch);
  await assert.rejects(limited.search('World War II', 4), /429/);
  await assert.rejects(limited.search('Albert Einstein', 4), /slow down/);
  assert.equal(sent, 1);
});

test('an article keeps up to four pictures: the first is its cover, none twice, older articles and clients still work', async () => {
  const pic = (c: string, page = '') => ({ url: `/api/content/images/${c.repeat(32)}.webp`, alt: `Picture ${c}`, credit: page ? { provider: 'Wikimedia Commons', author: 'A', license: 'CC0', licenseUrl: '', sourceUrl: page } : null });
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((x) => pic(x, `https://commons.wikimedia.org/wiki/File:${x}.jpg`));
  const tooMany = await as.post('/api/admin/knowledge/articles', article(history, { images: [a, b, c, d, e] }));
  assert.equal(tooMany.status, 400);
  assert.match(JSON.stringify(tooMany.error?.details), /At most 4 images/);
  assert.equal((await as.post('/api/admin/knowledge/articles', article(history, { images: [{ ...a, url: 'javascript:alert(1)' }] }))).status, 400);

  const made = await as.post('/api/admin/knowledge/articles', article(history, { title: 'Four pictures', status: 'published', images: [a, b, c, d] }));
  assert.equal(made.status, 201, JSON.stringify(made.error));
  const path = `/api/admin/knowledge/articles/${made.data.id}`;
  assert.deepEqual((await as.get(path)).data.images, [a, b, c, d]);
  const shown = (await read(`/api/content/knowledge/articles/${made.data.slug}`)).data.article;
  assert.deepEqual([shown.coverImage, shown.imageAlt, shown.imageCredit.sourceUrl], [a.url, a.alt, a.credit!.sourceUrl]);
  // Replaced, reordered, and one of them sent twice (another copy of the same Commons file).
  const changed = await as.patch(path, article(history, { images: [d, e, { ...e, url: a.url }] }));
  assert.deepEqual(changed.data.images, [d, e]);
  assert.equal(changed.data.coverImage, d.url);
  // A client that only knows of a cover changes the cover, not the others.
  const cover = await as.patch(path, article(history, { coverImage: b.url, imageAlt: b.alt, imageCredit: b.credit }));
  assert.deepEqual(cover.data.images, [b, e]);
  const none = await as.patch(path, article(history, { images: [] }));
  assert.deepEqual([none.data.images, none.data.coverImage, none.data.imageCredit], [[], '', null]);

  // Saved before several could be chosen: its cover is its one picture.
  await KnowledgeArticle.collection.updateOne({ slug: made.data.slug }, { $set: { coverImage: a.url, imageAlt: a.alt, imageCredit: a.credit }, $unset: { images: '' } });
  assert.deepEqual((await as.get(path)).data.images, [a]);
});

test('title suggestions: real subjects by the words typed, well-known ones first, asked for as seldom as possible', async () => {
  assert.ok(matchesTitle(['battle', 'pan'], 'Third Battle of Panipat'));
  assert.ok(!matchesTitle(['battle', 'pan'], 'Panther tank'));
  assert.ok(!matchesTitle(['india', 'ind'], 'India'), 'each word needs one of its own');

  const asked: string[] = [];
  const pages = [['Hiro', 'Topics referred to by the same term'], ['Hiroshima mon amour', '1959 film'], ['Atomic bombings of Hiroshima and Nagasaki', '1945 attacks in Japan'], ['Naruhito', 'Emperor of Japan'], ['Hiroshima', 'City in Japan'], ['Hirohito', 'Emperor'], ['Hiroshima Castle', 'Castle'], ['Hiroshima Bay', 'Bay'], ['List of Hiroshima topics', '']];
  const wiki = (async (input: string) => {
    const p = new URL(String(input)).searchParams;
    asked.push(p.get('gsrsearch') ?? `prefix ${p.get('gpssearch')}`);
    const found = p.get('gsrsearch')?.includes('intitle:electricity') && !p.get('gsrsearch')?.includes('discovered') ? [['Electricity', '']] : p.get('gsrsearch')?.includes('hiro') ? pages : [];
    return new Response(JSON.stringify({ query: { pages: found.map(([title, description], index) => ({ title, description, index })) } }));
  }) as unknown as typeof fetch;
  try {
    setTitleSearchProvider(new WikipediaTitleProvider(wiki));
    const res = await as.get('/api/admin/knowledge/title-suggestions?q=hiro');
    assert.deepEqual(res.data.results.map((t: any) => t.title), ['Atomic bombings of Hiroshima and Nagasaki', 'Hiroshima', 'Hirohito', 'Hiroshima Castle', 'Hiroshima Bay', 'Hiroshima mon amour']);
    assert.deepEqual((await suggestTitles('hiros', 5)).map((t) => t.title).includes('Hirohito'), false);
    assert.equal(asked.length, 1, 'the next letter narrowed the first answer');
    assert.deepEqual((await suggestTitles('Who discovered electricity?', 5)).map((t) => t.title), ['Electricity']);
    assert.deepEqual(await suggestTitles('qqqq', 5), []);
    assert.equal((await as.get('/api/admin/knowledge/title-suggestions?q=h')).status, 400);
    assert.equal((await call('GET', '/api/admin/knowledge/title-suggestions?q=hiro', undefined, member)).status, 403);
    setTitleSearchProvider({ name: 'Down', search: async () => Promise.reject(new Error('offline')) });
    const down = await as.get('/api/admin/knowledge/title-suggestions?q=hiro');
    assert.deepEqual([down.status, down.error?.code], [503, 'TITLE_SEARCH_UNAVAILABLE']);
  } finally {
    setTitleSearchProvider(new WikipediaTitleProvider());
  }
});

test('category options: the real categories first, then the ready-made ones that do not exist, never twice', async () => {
  const options = (await as.get('/api/admin/knowledge/categories/options')).data as Array<{ id: string | null; name: string }>;
  const names = options.map((o) => o.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  const wars = options.find((o) => o.name === 'Wars & Battles')!;
  assert.ok(wars.id, 'created earlier, so it is a real one');
  await as.delete(`/api/admin/knowledge/categories/${options.find((o) => o.name === 'Technology')!.id}`);
  assert.equal(((await as.get('/api/admin/knowledge/categories/options')).data as typeof options).find((o) => o.name === 'Technology')!.id, null, 'offered again once deleted');
  assert.equal((await call('GET', '/api/admin/knowledge/categories/options', undefined, member)).status, 403);
});

test('a chosen location keeps its coordinates; typed text and older articles have none', async () => {
  const place = { latitude: 34.3853, longitude: 132.4553, region: 'Hiroshima Prefecture', country: 'Japan', bounds: [] };
  const made = await as.post('/api/admin/knowledge/articles', article(history, { title: 'Located', location: 'Hiroshima, Japan', place }));
  assert.equal(made.status, 201, JSON.stringify(made.error));
  const path = `/api/admin/knowledge/articles/${made.data.id}`;
  assert.deepEqual((await as.get(path)).data.place, place);
  const cleared = await as.patch(path, article(history, { title: 'Located', location: '', place }));
  assert.equal(cleared.data.place, null, 'no location, no position');
  assert.equal((await as.patch(path, article(history, { location: 'X', place: { ...place, latitude: 91 } }))).status, 400);
  // An article saved before places had positions: only the text, and still editable.
  await KnowledgeArticle.collection.updateOne({ slug: made.data.slug }, { $set: { location: 'Old Delhi' }, $unset: { place: '' } });
  const old = (await as.get(path)).data;
  assert.deepEqual([old.location, old.place], ['Old Delhi', null]);
  assert.equal((await as.patch(path, article(history, { location: 'Old Delhi' }))).data.location, 'Old Delhi');
});

test('location search: relevant places from the built-in index; the online search only fills gaps and may fail', async () => {
  const index = new GazetteerProvider();
  const labels = async (q: string) => (await index.search(q, 8)).map((r) => r.label);
  const raj = await labels('Raj');
  assert.equal(raj[0], 'Rajasthan, India');
  assert.ok(raj.includes('Rajkot, Gujarat, India') && raj.length === 8, raj.join(' | '));
  assert.equal((await labels('japan'))[0], 'Japan');
  assert.equal((await labels('Hiroshima'))[0], 'Hiroshima, Japan');
  assert.equal((await labels('hiroshima, japan'))[0], 'Hiroshima, Japan');
  assert.equal((await labels('London'))[0], 'London, England, United Kingdom');
  for (const [q, label] of [['Haldighati', 'Haldighati, Rajasthan, India'], ['jallianwala', 'Jallianwala Bagh, Punjab, India'], ['Mesopotamia', 'Mesopotamia, Iraq']]) assert.equal((await index.search(q, 3))[0].label, label);
  const istanbul = (await index.search('Constantinople', 3))[0];
  assert.deepEqual([istanbul.label, istanbul.alias], ['Istanbul, Turkey', 'Constantinople']);

  let asked = 0;
  const feature = (name: string, osm_key: string, osm_value: string) => ({ geometry: { coordinates: [73.7, 24.9] }, properties: { osm_id: asked, name, osm_key, osm_value, state: 'Rajasthan', country: 'India' } });
  const photon = (respond: () => Response) => new PhotonProvider((async () => (asked++, respond())) as unknown as typeof fetch, undefined, [1]);
  const good = photon(() => new Response(JSON.stringify({ features: [feature('Khanwa', 'historic', 'battlefield'), feature('Khanwa Restaurant', 'amenity', 'restaurant')] })));
  const both = new CombinedProvider(index, good);
  await both.search('Raj', 8);
  assert.equal(asked, 0, 'the index knew enough');
  assert.deepEqual((await both.search('Khanwa', 8)).map((r) => r.label), ['Khanwa, Rajasthan, India']);
  assert.equal(asked, 1);

  setLocationSearchProvider(new CombinedProvider(index, photon(() => new Response('', { status: 503 }))));
  assert.equal((await as.get('/api/admin/knowledge/locations?q=Khanwa')).status, 503);
  assert.equal(asked, 3, 'asked again once, politely');
  assert.equal((await as.get('/api/admin/knowledge/locations?q=Zzyzxq')).status, 503);
  assert.equal(asked, 3, 'and then left alone for a while');
  const ok = await as.get('/api/admin/knowledge/locations?q=Rajasthan');
  assert.deepEqual([ok.status, ok.data.results[0].label, ok.data.results[0].country], [200, 'Rajasthan, India', 'India']);
  assert.equal((await as.get('/api/admin/knowledge/locations?q=R')).status, 400);
  assert.equal((await call('GET', '/api/admin/knowledge/locations?q=Raj', undefined, member)).status, 403);
  setLocationSearchProvider(new CombinedProvider());
});
