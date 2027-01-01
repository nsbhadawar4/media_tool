/**
 * Admin → Manage Pages: which user-facing pages normal users can open. Stored in the database, changed
 * only by administrators, audited, enforced by the API and the server-side page gate — and separate
 * from the landing page's sections.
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
import { PageConfig } from '../src/models/PageConfig';
import { ContentItem } from '../src/models/ContentItem';
import { ActivityLog } from '../src/models/ActivityLog';
import { USER_PAGES } from '../src/content/userPages';
import { seedPages } from '../src/services/pageVisibility';
import { publicContent } from '../src/services/publicContent';

const PASSWORD = 'Strong-Passw0rd';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
let admin: string;
let user: string;
let learner: string;

/** Closed to the 30-year-old `user` whatever the administrator sets: Courses and Classes are for under 18. */
const NOT_FOR_ADULTS = ['/classes', '/courses'];

async function login(email: string, role: 'user' | 'admin') {
  const res = await fetch(`${baseUrl}/api/auth/${role === 'admin' ? 'admin/' : ''}login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  return (res.headers.get('set-cookie') ?? '').match(/mt_session=[^;]+/)![0];
}

async function call(method: string, path: string, cookie?: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, data: json?.data, message: json?.message };
}
const set = (key: string, enabled: unknown, cookie: string | undefined = admin) => call('PATCH', `/api/admin/pages/${key}`, cookie, { enabled });
const sorted = (a: { hidden: string[]; home: string }) => ({ ...a, hidden: [...a.hidden].sort() });
const access = async (cookie: string) => sorted((await call('GET', '/api/pages/access', cookie)).data);
/** What the server-rendered page gate is told for this cookie. */
const gate = async (cookie?: string) => sorted(await publicContent.pageAccess(cookie?.replace('mt_session=', '')));

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([PageConfig.init(), ContentItem.init()]);
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  await User.create([
    { name: 'Root', email: 'root@example.com', role: 'admin', passwordHash },
    { name: 'Reader', age: 30, email: 'reader@example.com', role: 'user', passwordHash },
    { name: 'Learner', age: 12, email: 'kid@example.com', role: 'user', passwordHash },
  ]);
  admin = await login('root@example.com', 'admin');
  user = await login('reader@example.com', 'user');
  learner = await login('kid@example.com', 'user');
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});

test('before anything is stored every page is open; the first list adds them all as visible', async () => {
  assert.equal(await PageConfig.countDocuments(), 0);
  assert.deepEqual(await access(user), { hidden: NOT_FOR_ADULTS, home: '/dashboard' });
  assert.equal((await call('GET', '/api/trash', user)).status, 200);
  const res = await call('GET', '/api/admin/pages', admin);
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.map((p: { pageKey: string }) => p.pageKey), USER_PAGES.map((p) => p.pageKey));
  assert.ok(res.data.every((p: { enabled: boolean; updatedBy: unknown }) => p.enabled && p.updatedBy === null));
});

test('settings removed while the server runs come back as visible', async () => {
  await PageConfig.deleteMany({ pageKey: { $in: ['games', 'trash'] } });
  const res = await call('GET', '/api/admin/pages', admin);
  assert.equal(res.data.length, USER_PAGES.length);
  assert.ok(res.data.every((p: { enabled: boolean }) => p.enabled));
});

test('only administrators list or switch pages, and only their visibility', async () => {
  assert.equal((await call('GET', '/api/admin/pages')).status, 401);
  assert.equal((await call('GET', '/api/admin/pages', user)).status, 403);
  assert.equal((await set('courses', false, user)).status, 403);
  assert.equal((await set('courses', 'no')).status, 400);
  assert.equal((await call('PATCH', '/api/admin/pages/courses', admin, { enabled: false, route: '/evil' })).status, 400);
  assert.equal((await set('not-a-page', false)).status, 404);
  assert.equal((await call('GET', '/api/pages/access')).status, 401);
  assert.deepEqual((await access(user)).hidden, NOT_FOR_ADULTS);
});

test('hiding a page closes it for users and not for administrators; showing it again reopens it; both audited once', async () => {
  const hide = await set('activity', false);
  assert.equal(hide.status, 200);
  assert.equal(hide.message, 'Page disabled successfully');
  assert.deepEqual([hide.data.enabled, hide.data.updatedBy.name], [false, 'Root']);
  assert.deepEqual(await access(user), { hidden: ['/activity', ...NOT_FOR_ADULTS], home: '/dashboard' });
  assert.deepEqual((await access(admin)).hidden, []);

  await set('activity', false); // a repeated click changes nothing
  let log = await ActivityLog.find({ action: 'page_disabled' }).lean();
  assert.equal(log.length, 1);
  assert.deepEqual([log[0]!.targetName, log[0]!.metadata?.page, log[0]!.performedByEmail], ['Activity', 'activity', 'root@example.com']);

  // Another sign-in, and another deployment's seed, find the same state.
  assert.deepEqual((await access(await login('reader@example.com', 'user'))).hidden, ['/activity', ...NOT_FOR_ADULTS]);
  await seedPages();
  assert.equal((await PageConfig.findOne({ pageKey: 'activity' }).lean())!.enabled, false);

  const show = await set('activity', true);
  assert.equal(show.message, 'Page enabled successfully');
  assert.deepEqual((await access(user)).hidden, NOT_FOR_ADULTS);
  log = await ActivityLog.find({ action: 'page_enabled' }).lean();
  assert.equal(log.length, 1);
});

test('the page gate believes only a verified session: a forged admin cookie gets a visitor’s answer', async () => {
  await set('profile', false);
  assert.deepEqual(await gate(user), { hidden: [...NOT_FOR_ADULTS, '/profile'], home: '/dashboard' });
  assert.deepEqual((await gate(admin)).hidden, []);
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const forged = `mt_session=${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: String((await User.findOne({ role: 'admin' }))!._id), role: 'admin' })}.`;
  assert.deepEqual(await gate(forged), { hidden: ['/knowledge', '/profile'], home: '/' });
  assert.deepEqual(await gate(), { hidden: ['/knowledge', '/profile'], home: '/' });
  // Signed out: the same token no longer counts.
  const old = await login('root@example.com', 'admin');
  assert.deepEqual((await gate(old)).hidden, []);
  await call('POST', '/api/auth/logout', old);
  assert.deepEqual((await gate(old)).hidden, ['/knowledge', '/profile']);
  await set('profile', true);
});

test('the API refuses a hidden page’s data to users and visitors, never to administrators', async () => {
  const cases: Array<[string, string, string?]> = [
    ['trash', '/api/trash'],
    ['activity', '/api/activity'],
    ['dashboard', '/api/dashboard/recent'],
    ['manage-storage', '/api/dashboard/storage'],
    ['courses', '/api/content/courses', learner],
    ['knowledge', '/api/content/knowledge'],
  ];
  for (const [key, path, as = user] of cases) {
    assert.equal((await call('GET', path, as)).status, 200, `${path} open`);
    await set(key, false);
    assert.equal((await call('GET', path, as)).status, 403, `${path} hidden`);
    assert.equal((await call('GET', path, admin)).status, 200, `${path} for an administrator`);
    await set(key, true);
    assert.equal((await call('GET', path, as)).status, 200, `${path} open again`);
  }
  await set('classes', false);
  assert.equal((await call('GET', '/api/content/classes/class-1/subjects/math')).status, 403, 'visitors too');
  await set('classes', true);
});

test('Courses hidden: Admin course management is untouched', async () => {
  await set('courses', false);
  for (const path of ['/api/admin/classes', '/api/admin/content/courses', '/api/admin/manual-courses']) assert.equal((await call('GET', path, admin)).status, 200, path);
  await set('courses', true);
});

test('pages and landing page sections are separate: neither switch moves the other', async () => {
  const sections = async () => JSON.stringify((await call('GET', '/api/content/catalog')).data);
  const before = await sections();
  for (const key of ['courses', 'classes']) await set(key, false);
  assert.equal(await sections(), before);
  for (const key of ['courses', 'classes']) await set(key, true);
});

test('Games and Kid Games have one switch, their feature’s: Manage Pages reports it and refuses to change it', async () => {
  const enabled = async (key: string) => (await call('GET', '/api/admin/pages', admin)).data.find((p: { pageKey: string }) => p.pageKey === key).enabled;
  for (const key of ['games', 'kid-games']) {
    assert.equal((await set(key, false)).status, 409, key);
    // Whatever an earlier version stored for the page no longer counts.
    await PageConfig.updateOne({ pageKey: key }, { $set: { enabled: false } });
    assert.equal(await enabled(key), true);
    assert.deepEqual((await access(user)).hidden, NOT_FOR_ADULTS);
    const section = (await ContentItem.findOne({ type: 'section', key }))!;
    await call('PATCH', `/api/admin/content/items/${section._id}`, admin, { isEnabled: false });
    assert.equal(await enabled(key), false, 'the list follows the feature');
    await call('PATCH', `/api/admin/content/items/${section._id}`, admin, { isEnabled: true });
    assert.equal(await enabled(key), true);
  }
});

test('landing page hidden: visitors go to sign-in, signed-in users to their own area, administrators still open it', async () => {
  await set('landing', false);
  assert.deepEqual(await gate(), { hidden: ['/', '/knowledge'], home: '/login' });
  assert.deepEqual(await gate(user), { hidden: ['/', ...NOT_FOR_ADULTS], home: '/dashboard' });
  assert.deepEqual((await gate(admin)).hidden, []);
  await set('landing', true);
  assert.deepEqual(await gate(), { hidden: ['/knowledge'], home: '/' });
});

test('home moves to the first open page, and the last one can’t be hidden', async () => {
  await set('dashboard', false);
  assert.equal((await access(user)).home, '/manage-storage');
  const own = USER_PAGES.filter((p) => !p.isPublic && !p.section && p.audience !== 'minor').map((p) => p.pageKey);
  for (const key of own.slice(1, -1)) assert.equal((await set(key, false)).status, 200, key);
  assert.equal((await access(user)).home, '/settings');
  assert.equal((await set('settings', false)).status, 409);
  for (const key of own) await set(key, true);
  assert.deepEqual(await access(user), { hidden: NOT_FOR_ADULTS, home: '/dashboard' });
});
