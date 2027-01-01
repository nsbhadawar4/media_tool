/**
 * Age-based access: signup takes an age, the server alone works out the audience from it, and a page is
 * open only when the administrator shows it AND it is meant for that audience — for the page gate, the
 * menus and every API behind the page.
 */
import './setupTestEnv';

import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { createApp } from '../src/app';
import { User } from '../src/models/User';
import { Folder } from '../src/models/Folder';
import { Media } from '../src/models/Media';
import { PageConfig } from '../src/models/PageConfig';
import { ActivityLog } from '../src/models/ActivityLog';
import { USER_PAGES } from '../src/content/userPages';
import { publicContent } from '../src/services/publicContent';
import { apiRateLimiter, signupRateLimiter } from '../src/middleware/rateLimit';
import { signMediaToken } from '../src/services/tokenService';
import { audienceOf } from '../src/utils/audience';

const PASSWORD = 'Strong-Passw0rd';
const ID = 'a'.repeat(24);
const ADULT_ROUTES = ['/manage-storage', '/folders', '/media', '/documents', '/trash', '/activity', '/calculations', '/knowledge'];
const MINOR_ROUTES = ['/classes', '/courses'];
const STORAGE_ROUTES = ['/manage-storage', '/folders', '/media', '/documents', '/trash'];

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
let admin: string;
let minor: string;
let adult: string;

async function call(method: string, path: string, cookie?: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, data: json?.data, code: json?.code ?? json?.error?.code, text, cookie: (res.headers.get('set-cookie') ?? '').match(/mt_session=[^;]+/)?.[0] };
}
const signup = (email: string, extra: Record<string, unknown>) => call('POST', '/api/auth/signup', undefined, { name: 'New User', email, password: PASSWORD, confirmPassword: PASSWORD, ...extra });
const login = async (email: string, path = 'login') => (await call('POST', `/api/auth/${path}`, undefined, { email, password: PASSWORD })).cookie!;
const show = (key: string, enabled: boolean) => call('PATCH', `/api/admin/pages/${key}`, admin, { enabled });
const hiddenFor = async (cookie: string) => (await call('GET', '/api/pages/access', cookie)).data.hidden as string[];
const gate = (cookie: string) => publicContent.pageAccess(cookie.replace('mt_session=', ''));

/** Every storage endpoint, and the rest of what only adults have. */
const STORAGE_APIS: Array<[string, string, unknown?]> = [
  ['GET', '/api/folders'],
  ['GET', `/api/folders/${ID}`],
  ['POST', '/api/folders', { name: 'x' }],
  ['PATCH', `/api/folders/${ID}`, { name: 'y' }],
  ['DELETE', `/api/folders/${ID}`],
  ['POST', `/api/folders/${ID}/restore`],
  ['GET', '/api/media'],
  ['GET', `/api/media/${ID}`],
  ['GET', `/api/media/${ID}/raw`],
  ['GET', `/api/media/${ID}/thumb`],
  ['GET', `/api/media/${ID}/download`],
  ['POST', '/api/media/upload', {}],
  ['POST', '/api/media/presign', {}],
  ['POST', '/api/media/commit', {}],
  ['POST', '/api/media/bulk/delete', {}],
  ['POST', '/api/media/bulk/move', {}],
  ['PATCH', `/api/media/${ID}`, {}],
  ['POST', `/api/media/${ID}/move`, {}],
  ['DELETE', `/api/media/${ID}`],
  ['POST', `/api/media/${ID}/restore`],
  ['POST', `/api/media/${ID}/thumbnail`, {}],
  ['GET', '/api/search?q=x'],
  ['GET', '/api/dashboard/stats'],
  ['GET', '/api/dashboard/storage'],
  ['GET', '/api/trash'],
];
const KNOWLEDGE_APIS: Array<[string, string, unknown?]> = [
  ['GET', '/api/content/knowledge'],
  ['GET', '/api/content/knowledge/articles/anything'],
  ['POST', '/api/content/knowledge/articles/anything/hindi', {}],
];
/** Only for under 18. The classes' own endpoints answer 404 here when open: this database has no classes. */
const CLASS_APIS = ['/api/content/classes/class-1/subjects/math', '/api/content/classes/class-1/subjects/math/chapters/x', '/api/content/classes/class-1/subjects/math/manual-courses'];
const EDUCATION_APIS = ['/api/content/catalog', '/api/kid-games/progress', '/api/progress/classes', '/api/progress/overview', '/api/dashboard/recent'];

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await PageConfig.init();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await User.create({ name: 'Root', email: 'root@example.com', role: 'admin', passwordHash: await bcrypt.hash(PASSWORD, 4) });
  admin = await login('root@example.com', 'admin/login');
  minor = (await signup('minor@example.com', { age: 17 })).cookie!;
  adult = (await signup('adult@example.com', { age: 18 })).cookie!;
});

// These tests sign up and call more than one address may in a minute.
const resetLimits = () => {
  for (const ip of ['127.0.0.1', '::ffff:127.0.0.1', '::1']) for (const limiter of [apiRateLimiter, signupRateLimiter]) limiter.resetKey(ip);
};
beforeEach(resetLimits);

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});

test('signup requires a whole age from 1 to 120, as a number', async () => {
  for (const age of [undefined, null, '', '18', 'abc', 0, -5, 121, 17.5, true]) {
    resetLimits();
    const res = await signup('bad@example.com', { age });
    assert.equal(res.status, 400, String(age));
    assert.match(res.text, /"path":"age"/, String(age));
  }
  assert.equal(await User.countDocuments({ email: 'bad@example.com' }), 0);
});

test('the audience comes from the stored age; claims in the request change nothing and the age is never sent', async () => {
  const sneaky = await signup('sneaky@example.com', { age: 17, isAdult: true, audience: 'adult', role: 'admin' });
  assert.equal(sneaky.status, 201);
  assert.deepEqual([sneaky.data.audience, sneaky.data.ageRequired, sneaky.data.role], ['minor', false, 'user']);
  assert.equal((await User.findOne({ email: 'sneaky@example.com' }))!.age, 17);

  assert.equal((await call('GET', '/api/auth/me', minor)).data.audience, 'minor');
  assert.equal((await call('GET', '/api/auth/me', adult)).data.audience, 'adult');
  assert.equal((await call('GET', '/api/folders?age=18&isAdult=true', minor)).status, 403);
  await call('PATCH', '/api/auth/me', sneaky.cookie, { name: 'Renamed', age: 40, audience: 'adult' });
  assert.equal((await User.findOne({ email: 'sneaky@example.com' }))!.age, 17);
  assert.equal((await call('POST', '/api/auth/age', sneaky.cookie, { age: 40 })).status, 409, 'once stored it stays');

  const id = String((await User.findOne({ email: 'minor@example.com' }))!._id);
  for (const [path, cookie] of [['/api/auth/me', minor], ['/api/admin/users', admin], [`/api/admin/users/${id}`, admin], ['/api/reviews/public', undefined]] as const) {
    assert.doesNotMatch((await call('GET', path, cookie)).text, /"age"|ageRecordedAt/, path);
  }
  assert.ok(!('age' in (await User.findById(id))!.toJSON()));
  assert.equal(await ActivityLog.countDocuments({ $or: [{ message: /\b17\b/ }, { 'metadata.age': { $exists: true } }] }), 0);
});

test('under 18: education is open; storage, activity and the Knowledge Hub are closed on every path', async () => {
  assert.deepEqual((await hiddenFor(minor)).sort(), [...ADULT_ROUTES].sort());
  assert.deepEqual((await gate(minor)).hidden.sort(), [...ADULT_ROUTES].sort());
  assert.equal((await gate(minor)).home, '/dashboard');
  for (const [method, path, body] of [...STORAGE_APIS, ...KNOWLEDGE_APIS]) assert.equal((await call(method, path, minor, body)).status, 403, `${method} ${path}`);
  assert.equal((await call('GET', '/api/activity', minor)).status, 403);
  for (const path of ['/api/content/courses', ...EDUCATION_APIS]) assert.equal((await call('GET', path, minor)).status, 200, path);
  for (const path of CLASS_APIS) assert.notEqual((await call('GET', path, minor)).status, 403, path);
});

test('18 and over: everything is open but Courses and Classes, closed on every path', async () => {
  assert.deepEqual((await hiddenFor(adult)).sort(), MINOR_ROUTES);
  assert.deepEqual((await gate(adult)).hidden.sort(), MINOR_ROUTES);
  for (const path of ['/api/content/courses', '/api/content/courses/anything', ...CLASS_APIS]) assert.equal((await call('GET', path, adult)).status, 403, path);
  assert.equal((await call('POST', '/api/progress/lessons', adult, {})).status, 403);
  for (const path of ['/api/folders', '/api/media', '/api/search?q=x', '/api/dashboard/stats', '/api/dashboard/storage', '/api/trash', '/api/activity', '/api/content/knowledge', ...EDUCATION_APIS]) {
    assert.equal((await call('GET', path, adult)).status, 200, path);
  }
  assert.equal((await call('POST', '/api/folders', adult, { name: 'Mine' })).status, 201);
});

test('files a minor already has are kept but not served, by signed link either', async () => {
  const owner = (await User.findOne({ email: 'minor@example.com' }))!._id;
  await Folder.collection.insertOne({ ownerId: owner, name: 'Kept', isDeleted: false, parentFolder: null } as never);
  const token = signMediaToken({ sub: String(owner), mediaId: ID } as never);
  assert.equal((await call('GET', `/api/media/${ID}/raw?token=${token}`)).status, 403);
  const recent = await call('GET', '/api/dashboard/recent', minor);
  assert.deepEqual(recent.data, { recentUploads: [], recentFolders: [], recentActivity: [] });
  // Their stored age now says adult: the same session has everything back.
  await User.updateOne({ _id: owner }, { $set: { age: 18 } });
  assert.deepEqual((await hiddenFor(minor)).sort(), MINOR_ROUTES);
  assert.equal((await call('GET', '/api/folders', minor)).data.folders[0].name, 'Kept');
  await User.updateOne({ _id: owner }, { $set: { age: 17 } });
  assert.equal(await Media.countDocuments({ ownerId: owner }), 0);
});

test('a stored age grows with time, never early', () => {
  const at = (iso: string) => audienceOf({ age: 17, ageRecordedAt: new Date('2026-03-10T00:00:00Z') }, new Date(iso));
  assert.equal(at('2027-03-09T23:00:00Z'), 'minor');
  assert.equal(at('2027-03-10T00:00:00Z'), 'adult');
  assert.equal(audienceOf({ age: 18 }), 'adult');
  assert.equal(audienceOf({}), null);
});

test('Storage hidden by the administrator closes it for adults with its pages and APIs; shown again, it is back', async () => {
  assert.equal((await show('manage-storage', false)).status, 200);
  assert.deepEqual((await hiddenFor(adult)).sort(), [...STORAGE_ROUTES, ...MINOR_ROUTES].sort());
  for (const [method, path, body] of STORAGE_APIS) assert.equal((await call(method, path, adult, body)).status, 403, `${method} ${path}`);
  assert.equal((await call('GET', '/api/folders', admin)).status, 200, 'administrators keep it');
  const folders = (await call('GET', '/api/admin/pages', admin)).data.find((p: { pageKey: string }) => p.pageKey === 'folders');
  assert.deepEqual([folders.enabled, folders.closedBy, folders.audience], [true, 'Storage Management', 'adult']);
  await show('manage-storage', true);
  assert.deepEqual((await hiddenFor(adult)).sort(), MINOR_ROUTES);
  assert.equal((await call('GET', '/api/folders', adult)).data.folders[0].name, 'Mine', 'nothing was lost');
  assert.ok((await hiddenFor(minor)).includes('/manage-storage'), 'showing it never opens it to a minor');
});

test('Knowledge Hub: adults while it is shown; signed-out visitors and minors never; administrators always', async () => {
  const status = async (cookie?: string) => (await call('GET', '/api/content/knowledge', cookie)).status;
  assert.deepEqual([await status(), await status(adult), await status(minor), await status(admin)], [401, 200, 403, 200]);
  for (const [method, path, body] of KNOWLEDGE_APIS) assert.equal((await call(method, path, undefined, body)).status, 401, `${method} ${path}`);
  assert.deepEqual((await publicContent.pageAccess(undefined)).hidden, ['/knowledge'], 'the server-rendered page is closed to visitors too');
  assert.deepEqual((await publicContent.pageAccess('not-a-session')).hidden, ['/knowledge']);
  await show('knowledge', false);
  assert.deepEqual([await status(), await status(adult), await status(minor), await status(admin)], [401, 403, 403, 200]);
  assert.equal((await call('GET', '/api/admin/knowledge/stats', admin)).status, 200);
  await show('knowledge', true);
});

test('signed-out visitors keep the website’s class pages', async () => {
  assert.ok(!(await publicContent.pageAccess(undefined)).hidden.includes('/classes'));
  for (const path of CLASS_APIS) assert.notEqual((await call('GET', path)).status, 403, path);
  await show('classes', false);
  assert.ok((await publicContent.pageAccess(undefined)).hidden.includes('/classes'), 'unless the administrator hides them');
  for (const path of CLASS_APIS) assert.equal((await call('GET', path)).status, 403, path);
  await show('classes', true);
});

test('an education page hidden by the administrator is hidden at every age', async () => {
  await show('courses', false);
  for (const cookie of [minor, adult]) {
    assert.ok((await hiddenFor(cookie)).includes('/courses'));
    assert.equal((await call('GET', '/api/content/courses', cookie)).status, 403);
  }
  await show('courses', true);
});

test('one page every age can open always stays', async () => {
  // Games and Kid Games don't count: their feature's switch (Manage Games) can close them.
  const everyone = USER_PAGES.filter((p) => !p.isPublic && !p.section && p.audience === 'all').map((p) => p.pageKey);
  for (const key of everyone.slice(0, -1)) assert.equal((await show(key, false)).status, 200, key);
  assert.equal((await show(everyone.at(-1)!, false)).status, 409, 'storage is still shown, but not to a minor');
  assert.equal((await gate(minor)).home, '/courses');
  assert.equal((await gate(adult)).home, '/manage-storage');
  for (const key of everyone) await show(key, true);
});

test('an account without an age signs in, is asked for it once, and gets its files back with it', async () => {
  const legacy = await User.create({ name: 'Legacy', email: 'legacy@example.com', passwordHash: await bcrypt.hash(PASSWORD, 4) });
  await Folder.collection.insertOne({ ownerId: legacy._id, name: 'Old files', isDeleted: false, parentFolder: null } as never);
  const cookie = await login('legacy@example.com');
  const me = await call('GET', '/api/auth/me', cookie);
  assert.deepEqual([me.data.audience, me.data.ageRequired, me.data.onboardingRequired], [null, true, false]);
  const refused = await call('GET', '/api/folders', cookie);
  assert.deepEqual([refused.status, refused.code], [403, 'AGE_REQUIRED']);
  const courses = await call('GET', '/api/content/courses', cookie);
  assert.deepEqual([courses.status, courses.code], [403, 'AGE_REQUIRED']);
  for (const age of [0, 121, '30', undefined]) assert.equal((await call('POST', '/api/auth/age', cookie, { age })).status, 400);
  // Two at once: one is stored, the other refused.
  const both = await Promise.all([30, 12].map((age) => call('POST', '/api/auth/age', cookie, { age })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  await User.updateOne({ _id: legacy._id }, { $set: { age: 30 } });
  assert.equal((await call('GET', '/api/folders', cookie)).data.folders[0].name, 'Old files');
  assert.equal((await call('POST', '/api/auth/age', undefined, { age: 30 })).status, 401);
  assert.equal((await call('POST', '/api/auth/age', admin, { age: 30 })).status, 403);
});

test('administrators are never asked for an age or limited by one', async () => {
  const me = await call('GET', '/api/auth/me', admin);
  assert.deepEqual([me.data.audience, me.data.ageRequired], [null, false]);
  assert.deepEqual(await hiddenFor(admin), []);
  for (const path of ['/api/folders', '/api/media', '/api/trash', '/api/admin/users', '/api/admin/pages']) assert.equal((await call('GET', path, admin)).status, 200, path);
  await User.updateOne({ email: 'root@example.com' }, { $set: { age: 10 } });
  assert.equal((await call('GET', '/api/folders', admin)).status, 200);
});
