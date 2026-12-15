/** The Contact page's enquiry form through the real HTTP stack: what is sent, refused and reported. */
import './setupTestEnv';
process.env.SUPPORT_EMAIL = 'Help Desk <support@example.com>';

import test, { before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { flushBackgroundTasks } from '../src/services/backgroundTasks';
import type { EmailMessage } from '../src/services/email';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
let sent: EmailMessage[] = [];
let failing = false;
/** Addresses the provider refuses. */
let refused: string[] = [];

const good = { name: 'Asha Rao', email: 'Asha@Example.com', topic: 'My account', message: 'Please help me\nclose my <b>account</b>.' };

async function post(body: unknown) {
  const res = await fetch(`${baseUrl}/api/enquiries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const answer = { status: res.status, body: await res.json() };
  // The confirmation goes out after the response.
  await flushBackgroundTasks();
  return answer;
}

before(async () => {
  // Imported here so SUPPORT_EMAIL above is set before config/env reads it.
  const { createApp } = await import('../src/app');
  const { getEmailProvider } = await import('../src/services/email');
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  mock.method(getEmailProvider(), 'send', async (message: EmailMessage) => {
    if (failing || refused.includes(message.to)) throw new Error('smtp down');
    sent.push(message);
  });
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  sent = [];
  failing = false;
  refused = [];
  // Each test starts with a fresh rate-limit budget.
  for (const c of await mongoose.connection.db!.collections()) if (/rate/i.test(c.collectionName)) await c.deleteMany({});
});

test('an enquiry is emailed to support, replying to the sender, with its text escaped', async () => {
  const res = await post(good);
  assert.equal(res.status, 201);
  assert.equal(sent[0]!.to, 'support@example.com');
  assert.equal(sent[0]!.replyTo, 'asha@example.com');
  assert.match(sent[0]!.html, /&lt;b&gt;account&lt;\/b&gt;/);
  assert.ok(sent[0]!.text.includes(good.message));
});

test('the sender gets a confirmation at the address they typed, without the text they typed', async () => {
  await post(good);
  assert.equal(sent.length, 2);
  const mail = sent[1]!;
  assert.equal(mail.to, 'asha@example.com');
  assert.equal(mail.replyTo, 'support@example.com');
  assert.match(mail.text, /My account/);
  for (const body of [mail.subject, mail.text, mail.html]) assert.doesNotMatch(body, /Asha|Please help me/);
});

test('a confirmation that cannot be delivered does not fail the enquiry', async () => {
  refused = ['asha@example.com'];
  assert.equal((await post(good)).status, 201);
  assert.deepEqual(sent.map((m) => m.to), ['support@example.com']);
});

test('support writing from its own address gets the enquiry only', async () => {
  await post({ ...good, email: 'Support@example.com' });
  assert.equal(sent.length, 1);
});

test('bad input is refused and nothing is sent', async () => {
  for (const bad of [{ name: ' ' }, { email: 'nope' }, { topic: 'Other' }, { message: 'short' }, { message: 'x'.repeat(2001) }]) {
    assert.equal((await post({ ...good, ...bad })).status, 400, JSON.stringify(bad).slice(0, 40));
  }
  assert.equal(sent.length, 0);
});

test('line breaks in the name cannot reach the subject', async () => {
  await post({ ...good, name: 'Asha\r\nBcc: x@example.com' });
  assert.doesNotMatch(sent[0]!.subject, /[\r\n]/);
});

test('a filled-in hidden field sends nothing', async () => {
  assert.equal((await post({ ...good, website: 'http://spam.example' })).status, 201);
  assert.equal(sent.length, 0);
});

test('a delivery failure is reported, not hidden', async () => {
  failing = true;
  const res = await post(good);
  assert.equal(res.status, 503);
  assert.equal(res.body.error.code, 'ENQUIRY_NOT_SENT');
  assert.equal(sent.length, 0);
});

test('the sixth enquiry in an hour is refused', async () => {
  for (let i = 0; i < 5; i += 1) assert.equal((await post(good)).status, 201);
  assert.equal((await post(good)).status, 429);
});
