/**
 * The two sign-in pages: the public one (/login → POST /api/auth/login and /login/mobile) is
 * for normal accounts, and the admin panel's own (/admin/login → POST /api/auth/admin/login) is
 * for administrators. Each refuses the other's accounts without starting a session, and a wrong
 * password never reveals which page an account belongs to.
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
import { flushBackgroundTasks } from '../src/services/backgroundTasks';

const PASSWORD = 'Strong-Passw0rd';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;

async function call(path: string, body: unknown, cookie?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: path.startsWith('/api/admin') || path === '/api/auth/me' ? 'GET' : 'POST',
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await flushBackgroundTasks();
  const json = (await res.json().catch(() => null)) as { data?: any; error?: { message: string; code?: string } } | null;
  const session = (res.headers.get('set-cookie') ?? '').match(/mt_session=[^;]+/)?.[0];
  return { status: res.status, data: json?.data, error: json?.error, cookie: session && !session.endsWith('=') ? session : undefined };
}

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.init();
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  await User.create([
    { name: 'Root', email: 'root@example.com', role: 'admin', passwordHash },
    { name: 'Ella', email: 'ella@example.com', role: 'user', passwordHash },
  ]);
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});

test('an administrator signs in on the admin page and gets the admin panel', async () => {
  const login = await call('/api/auth/admin/login', { email: 'root@example.com', password: PASSWORD });
  assert.equal(login.status, 200);
  assert.equal(login.data.role, 'admin');
  assert.ok(login.cookie, 'a session is started');
  assert.equal((await call('/api/admin/stats', undefined, login.cookie)).status, 200);
});

test('an administrator is refused on the public sign-in page, with no session', async () => {
  const res = await call('/api/auth/login', { email: 'root@example.com', password: PASSWORD });
  assert.deepEqual([res.status, res.error?.code], [403, 'USE_ADMIN_LOGIN']);
  assert.equal(res.cookie, undefined);
});

test('a normal account signs in on the public page and is refused on the admin page', async () => {
  const ok = await call('/api/auth/login', { email: 'ella@example.com', password: PASSWORD });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.role, 'user');

  const refused = await call('/api/auth/admin/login', { email: 'ella@example.com', password: PASSWORD });
  assert.deepEqual([refused.status, refused.error?.code], [403, 'NOT_AN_ADMIN']);
  assert.equal(refused.cookie, undefined, 'no session for a normal account on the admin page');
});

test('a wrong password or unknown email gets the same answer on either page', async () => {
  for (const path of ['/api/auth/login', '/api/auth/admin/login']) {
    const wrongAdmin = await call(path, { email: 'root@example.com', password: 'Wrong-Passw0rd' });
    const wrongUser = await call(path, { email: 'ella@example.com', password: 'Wrong-Passw0rd' });
    const unknown = await call(path, { email: 'nobody@example.com', password: PASSWORD });
    for (const r of [wrongAdmin, wrongUser, unknown]) {
      assert.deepEqual([r.status, r.error?.message], [401, 'Invalid email or password'], path);
    }
  }
});
