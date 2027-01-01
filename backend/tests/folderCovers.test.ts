/** The photo a folder's card shows: always one that is in the folder now, never one in Trash or moved away. */
import './setupTestEnv';

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { User } from '../src/models/User';
import { Folder, type IFolder } from '../src/models/Folder';
import { Media } from '../src/models/Media';
import { signSessionToken } from '../src/services/tokenService';
import { createFolder } from '../src/services/folderService';

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
let owner: string;
let cookie: string;
let clock = 0;

const folderIn = (name: string, parent: IFolder | null = null) => createFolder({ ownerId: owner, name, parentFolder: parent ? String(parent._id) : null, createdBy: owner });
const photo = (folder: IFolder, name: string, extra: Record<string, unknown> = {}) =>
  Media.create({ ownerId: owner, folderId: folder._id, originalName: name, storedName: name, storageKey: `images/${name}`, storageProvider: 'local', mimeType: 'image/jpeg', fileType: 'image', size: 1, createdAt: new Date(1_700_000_000_000 + ++clock * 1000), ...extra });
const read = async (path: string) => (await (await fetch(`${baseUrl}/api/folders${path}`, { headers: { cookie } })).json()).data;
/** Cover name per folder, at the top level or inside `parent`; both endpoints must agree. */
async function covers(parent?: IFolder): Promise<Record<string, string | null>> {
  const named = (list: Array<{ name: string; coverImage: { originalName: string; viewUrl: string } | null }>) =>
    Object.fromEntries(list.map((f) => [f.name, f.coverImage ? (assert.match(f.coverImage.viewUrl, /token=/), f.coverImage.originalName) : null]));
  const listed = named((await read(parent ? `?parentFolder=${parent._id}` : '')).folders);
  if (parent) assert.deepEqual(named((await read(`/${parent._id}`)).subfolders), listed);
  return listed;
}

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const user = await User.create({ age: 30, email: 'owner@example.com', name: 'Owner', passwordHash: 'unused', role: 'user' });
  owner = String(user._id);
  cookie = `${env.COOKIE_NAME}=${signSessionToken({ sub: owner, role: 'user', email: user.email, name: user.name })}`;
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
  await Promise.all([Folder.deleteMany({}), Media.deleteMany({})]);
});

test('the chosen cover stays; in Trash, moved away or gone, the first photo in the folder takes over', async () => {
  const top = await folderIn('Top');
  const chairs = await folderIn('Chairs', top);
  const other = await folderIn('Other', top);
  await photo(chairs, 'first.jpg');
  const chosen = await photo(chairs, 'chosen.jpg');
  await Folder.updateOne({ _id: chairs._id }, { coverImage: chosen._id });
  assert.equal((await covers(top)).Chairs, 'chosen.jpg');
  await Media.updateOne({ _id: chosen._id }, { isDeleted: true });
  assert.equal((await covers(top)).Chairs, 'first.jpg');
  await Media.updateOne({ _id: chosen._id }, { isDeleted: false });
  assert.equal((await covers(top)).Chairs, 'chosen.jpg', 'restored, it is the cover again');
  await Media.updateOne({ _id: chosen._id }, { folderId: other._id });
  assert.deepEqual(await covers(top), { Chairs: 'first.jpg', Other: 'chosen.jpg' });
  await Media.deleteOne({ _id: chosen._id });
  assert.deepEqual(await covers(top), { Chairs: 'first.jpg', Other: null });
});

test('a folder without photos of its own shows one from its nearest subfolder; documents are no cover', async () => {
  const top = await folderIn('Top');
  const near = await folderIn('Near', top);
  const deep = await folderIn('Deep', near);
  await photo(top, 'list.pdf', { fileType: 'document', mimeType: 'application/pdf' });
  await photo(deep, 'deep.jpg');
  assert.deepEqual(await covers(), { Top: 'deep.jpg' });
  await photo(near, 'near.jpg');
  assert.deepEqual(await covers(), { Top: 'near.jpg' });
  await Folder.updateMany({ _id: { $in: [near._id, deep._id] } }, { isDeleted: true });
  assert.deepEqual(await covers(), { Top: null });
});

test('another account’s photo is never a cover', async () => {
  const top = await folderIn('Top');
  await photo(top, 'theirs.jpg', { ownerId: new mongoose.Types.ObjectId() });
  assert.deepEqual(await covers(), { Top: null });
});
