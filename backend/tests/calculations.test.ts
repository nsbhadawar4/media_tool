/**
 * Smart Calculation: the arithmetic, what is accepted from the AI's reading of a bill, and the whole
 * API behind /calculations — adults only, private to the owner, nothing uncertain passed off as known.
 * The AI itself is a stand-in here; files, database and HTTP are real.
 */
import './setupTestEnv';

import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import sharp from 'sharp';

import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { User } from '../src/models/User';
import { ActivityLog } from '../src/models/ActivityLog';
import { Calculation } from '../src/models/Calculation';
import { Media } from '../src/models/Media';
import { apiRateLimiter, billScanRateLimiter } from '../src/middleware/rateLimit';
import { flushBackgroundTasks } from '../src/services/backgroundTasks';
import { searchedDate } from '../src/services/calculations/calculationService';
import { billFromReply, BillReadError, compareReadings, readBill, setBillReaders, type BillReply } from '../src/services/calculations/extract';
import { periodStart } from '../src/services/calculations/period';
import { lineTotal, parseMoney, parseQuantity, quantityText, totalsOf, unitPriceFromAmount } from '../src/services/calculations/money';
import { AiProviderError, type AiProvider } from '../src/services/curriculum/providers';
import { signSessionToken } from '../src/services/tokenService';

// ------------------------------------------------------------------------------------ arithmetic

test('money is read exactly, or not at all', () => {
  const cases: Array<[string, number | null]> = [
    ['60', 6000], ['120.5', 12050], ['120.50', 12050], ['₹ 1,245.50', 124550], ['Rs. 60/-', 6000], ['1,24,500', 12450000], ['०', 0], ['६०', 6000], ['.5', 50], ['0', 0], ['45.500', 4550],
    ['12,50', null], ['1.005', null], ['-5', null], ['', null], ['abc', null], ['1e3', null], ['6O', null], ['1.2.3', null], ['99999999999999', null], ['NaN', null], ['Infinity', null],
  ];
  for (const [text, minor] of cases) assert.equal(parseMoney(text), minor, text);
});

test('quantities: decimals and written fractions, above zero', () => {
  const cases: Array<[string, number | null]> = [['2', 2000], ['1.5', 1500], ['0.250', 250], ['½', 500], ['1½', 1500], ['1/2', 500], ['3/4', 750], ['1 1/2', 1500], ['०२', 2000], ['0', null], ['-1', null], ['1.2345', null], ['3/2', null], ['two', null], ['', null], ['100001', null]];
  for (const [text, milli] of cases) assert.equal(parseQuantity(text), milli, text);
  assert.deepEqual([1500, 2000, 250, 1].map(quantityText), ['1.5', '2', '0.25', '0.001']);
});

test('totals are exact where floating point is not', () => {
  const sum = (lines: Array<[string, string]>) => totalsOf(lines.map(([q, p]) => lineTotal(parseQuantity(q)!, parseMoney(p)!)), 0, 0).grandTotalMinor;
  assert.equal(sum([['2', '60'], ['3', '50'], ['1', '40']]), 31000);
  assert.equal(sum([['2', '120'], ['3', '60'], ['1', '55']]), 47500);
  assert.equal(sum([['1', '0.1'], ['1', '0.2']]), 30);
  assert.equal(sum([['1.5', '120.50']]), 18075);
  assert.equal(sum([['0.333', '10']]), 333);
  assert.equal(sum([['0.5', '0.01']]), 1, 'half a paisa rounds up');
  assert.equal(sum([['3', '1.15']]), 345);
  assert.equal(lineTotal(100_000_000, 100_000_000), 10_000_000_000_000, 'the largest line is still exact');
  assert.deepEqual(totalsOf([10000], 1500, 250), { subtotalMinor: 10000, grandTotalMinor: 8750, discountTooBig: false });
  assert.deepEqual(totalsOf([100], 500, 0), { subtotalMinor: 100, grandTotalMinor: 0, discountTooBig: true });
  assert.equal(unitPriceFromAmount(25000, 5000), 5000);
  assert.equal(unitPriceFromAmount(10000, 3000), null, '3 for ₹100 has no exact unit price');
});

// ------------------------------------------------------------------------------------ the reading

type Row = BillReply['items'][number];
const row = (line: string, r: Partial<Row> = {}): Row => ({ line, name: null, nameConfidence: 'high', quantity: null, quantityConfidence: 'high', unit: null, unitPrice: null, lineAmount: null, priceConfidence: 'high', ...r });
const reply = (items: Row[], rest: Partial<BillReply> = {}): BillReply => ({ isBill: true, readable: true, shopName: null, currency: null, items, discounts: [], extraCharges: [], grandTotal: null, ...rest });
const first = (r: Row) => billFromReply(reply([r])).items[0]!;

test('a number the AI did not copy from the line is dropped, not trusted', () => {
  const guessed = first(row('Milk ? 60', { name: 'Milk', quantity: '1', unitPrice: '60' }));
  assert.deepEqual([guessed.quantityMilli, guessed.confidence.quantity, guessed.unitPriceMinor], [null, 'unreadable', 6000]);
  const same = first(row('Milk 60', { name: 'Milk', quantity: '60', unitPrice: '60', lineAmount: '60' }));
  assert.deepEqual([same.quantityMilli, same.unitPriceMinor, same.billAmountMinor], [60000, null, null], 'one written number is one value');
  const invented = first(row('Sugar', { name: 'Sugar', quantity: '2', unitPrice: '45' }));
  assert.deepEqual([invented.quantityMilli, invented.unitPriceMinor], [null, null]);
  const doubted = first(row('Rice 2 x 1?0', { name: 'Ri?e', quantity: '2', unitPrice: '120', priceConfidence: 'unreadable' }));
  assert.deepEqual([doubted.unitPriceMinor, doubted.confidence.price, doubted.confidence.name], [null, 'unreadable', 'low']);
});

test('formats of the same number agree, and a line amount gives a unit price only when exact', () => {
  const rice = first(row('Basmati 1.5 120.50 180.75', { name: 'Basmati', quantity: '1.5', unitPrice: '120.5', lineAmount: '180.75' }));
  assert.deepEqual([rice.quantityMilli, rice.unitPriceMinor, rice.billAmountMinor], [1500, 12050, 18075]);
  const big = first(row('Gold 1 x 1,24,500.00', { name: 'Gold', quantity: '1', unitPrice: '124500' }));
  assert.equal(big.unitPriceMinor, 12450000);
  const half = first(row('Paneer ½ kg x 400', { name: 'Paneer', quantity: '½', unit: 'kg', unitPrice: '400' }));
  assert.deepEqual([half.quantityMilli, half.unit, half.unitPriceMinor], [500, 'kg', 40000]);
  const flour = first(row('Aata 5kg = 250', { name: 'Aata', quantity: '5', unit: 'kg', lineAmount: '250' }));
  assert.deepEqual([flour.unitPriceMinor, flour.confidence.price], [5000, 'medium'], 'worked out, so the user is asked to look');
  const eggs = first(row('Eggs 3 = 100', { name: 'Eggs', quantity: '3', lineAmount: '100' }));
  assert.deepEqual([eggs.unitPriceMinor, eggs.billAmountMinor], [null, 10000]);
});

test('a line with one amount and no quantity costs that amount; an unreadable quantity stays unknown', () => {
  const amounts = (r: Row) => { const i = first(r); return [i.quantityMilli, i.unitPriceMinor, i.billAmountMinor]; };
  for (const as of ['unitPrice', 'lineAmount'] as const) assert.deepEqual(amounts(row('Patel 200', { name: 'Patel', [as]: '200' })), [null, null, 20000], as);
  assert.deepEqual(amounts(row('Milk ? 60', { name: 'Milk', unitPrice: '60' })), [null, 6000, null]);
  assert.deepEqual(amounts(row('Milk x 60', { name: 'Milk', unitPrice: '60' })), [null, 6000, null]);
});

test('totals at the foot count only when surely there; an unreadable bill is refused', () => {
  const bill = (rest: Partial<BillReply>) => billFromReply(reply([row('Milk 2 x 60', { name: 'Milk', quantity: '2', unitPrice: '60' })], rest));
  assert.equal(bill({ grandTotal: { line: 'TOTAL 500', amount: '500', confidence: 'high' } }).receiptTotalMinor, 50000);
  assert.equal(bill({ grandTotal: { line: 'TOTAL', amount: '120', confidence: 'high' } }).receiptTotalMinor, null);
  assert.equal(bill({ grandTotal: { line: 'TOTAL 5?0', amount: '500', confidence: 'low' } }).receiptTotalMinor, null);
  const charged = bill({ discounts: [{ line: 'Discount -10.75', amount: '-10.75', confidence: 'high' }], extraCharges: [{ line: 'Delivery 20', amount: '20', confidence: 'high' }, { line: 'Packing 5', amount: '5', confidence: 'medium' }], currency: 'inr', shopName: ' Sharma  Store ' });
  assert.deepEqual([charged.discountMinor, charged.extraChargesMinor, charged.currency, charged.title], [1075, 2500, 'INR', 'Sharma Store']);
  const refused = (r: BillReply) => assert.throws(() => billFromReply(r), (e: unknown) => e instanceof BillReadError && e.code === 'unreadable');
  refused(reply([], { readable: false }));
  refused(reply([row('x')], { isBill: false }));
  refused(reply([]));
  refused(reply([row('?? ?', { name: '??' }), row('', { name: null })]));
});

const provider = (model: string, json: () => Promise<unknown>): AiProvider => ({ name: 'gemini', model, json: json as AiProvider['json'] });
const MILK = reply([row('Milk 2 x 60', { name: 'Milk', quantity: '2', unitPrice: '60' })]);

test('a bill is read twice; a slow or failing main model is replaced by the backup, and one reading is enough', async () => {
  const file = { mimeType: 'image/jpeg' as const, data: '' };
  const fail = (code: 'upstream' | 'rate_limited' | 'auth') => () => Promise.reject(new AiProviderError(code, code));
  const never = () => new Promise<never>(() => undefined);
  let asked = 0;
  const backup = provider('b', async () => (asked++, MILK));
  const read = (main: () => Promise<unknown>, second = backup, options = { secondWaitMs: 30, deadlineMs: 300 }) => (setBillReaders([provider('a', main), second]), (asked = 0), readBill(file, options));
  assert.equal((await read(async () => MILK)).items.length, 1);
  assert.equal(asked, 1);
  for (const main of [fail('upstream'), never, async () => ({ nonsense: true })]) {
    assert.equal((await read(main)).items[0]!.name, 'Milk');
    assert.equal(asked, 2, 'the backup’s own second reading takes its place');
  }
  let once = 0;
  assert.equal((await read(never, provider('b', () => (once++ ? never() : Promise.resolve(MILK))))).items[0]!.name, 'Milk', 'no second reading in time');
  const code = (p: Promise<unknown>) => p.then(() => 'read', (e: BillReadError) => e.code);
  assert.equal(await code(read(fail('rate_limited'), provider('b', fail('upstream')))), 'busy');
  assert.equal(await code(read(fail('auth'), provider('b', fail('auth')))), 'unavailable');
  assert.equal(await code(read(never, provider('b', never))), 'busy');
  const blurred = async () => reply([], { readable: false });
  assert.equal(await code(read(blurred, provider('b', blurred))), 'unreadable');
  setBillReaders([]);
  assert.equal(await code(readBill(file)), 'unavailable');
});

test('two readings compared: what both have is certain, what they differ on is not, and nothing made up gets in', () => {
  const line = (name: string, quantity: string | null, lineAmount: string, over: Partial<Row> = {}) => row(`${quantity ?? ''} ${name} ${lineAmount}`, { name, quantity, quantityConfidence: quantity ? 'medium' : 'unreadable', lineAmount, priceConfidence: 'medium', ...over });
  const bill = (amount: string, rest: Partial<BillReply> = {}) => billFromReply(reply([line('Rajshree', '4', amount), line('Patel', null, '200'), line('Dairy Milk', '1', '110', { corrected: 'amount' })], rest));
  const sure = (b: ReturnType<typeof bill>) => b.items.map((i) => [i.confidence.quantity, i.confidence.price]);

  const same = compareReadings(bill('1400'), bill('1400'));
  assert.deepEqual(sure(same), [['high', 'high'], ['unreadable', 'unreadable'], ['high', 'low']], 'a number written over stays to be checked, however often it is read alike');
  const differ = compareReadings(bill('1400'), bill('140'));
  assert.deepEqual([differ.items[0]!.billAmountMinor, differ.items[0]!.confidence.price], [140000, 'low']);

  const foot = (amount: string) => ({ grandTotal: { line: `Total ${amount}`, amount, confidence: 'high' as const } });
  assert.equal(compareReadings(bill('1400', foot('9590')), bill('1400')).receiptTotalMinor, null, 'a total only one of them saw');
  assert.equal(compareReadings(bill('1400', foot('9590')), null).receiptTotalMinor, null);
  assert.equal(compareReadings(bill('1400', foot('1710')), null).receiptTotalMinor, 171000, '1400 + 200 + 110');
  assert.equal(compareReadings(bill('1400', foot('1900')), bill('1400', foot('1900'))).receiptTotalMinor, 190000, 'a real difference is still reported');
  const proven = compareReadings(bill('140', foot('1710')), bill('1400', foot('1710')));
  assert.equal(proven.items[0]!.billAmountMinor, 140000, 'the reading that adds up to the bill’s total wins');

  const short = billFromReply(reply([line('Rajshree', '4', '1400'), line('Dairy Milk', '1', '110')]));
  const whole = compareReadings(short, bill('1400'));
  assert.deepEqual([whole.items.length, whole.items[1]!.confidence.price, whole.items[0]!.confidence.price], [3, 'unreadable', 'high'], 'a skipped line is not lost');
});

test('a search can name a date', () => {
  const cases: Array<[string, object | null]> = [['January', { month: 1 }], ['jan 2027', { month: 1, year: 2027 }], ['1 Jan', { month: 1, day: 1 }], ['01 Jan 2027', { month: 1, day: 1, year: 2027 }], ['Jan 5, 2027', { month: 1, day: 5, year: 2027 }], ['31/12/2026', { day: 31, month: 12, year: 2026 }], ['2027-01-01', { year: 2027, month: 1, day: 1 }], ['2027', { year: 2027 }], ['milk', null], ['ja', null], ['120', null]];
  for (const [text, date] of cases) assert.deepEqual(searchedDate(text), date, text);
});

test('a period starts at midnight where the user is, so many calendar months back', () => {
  const at = (period: Parameters<typeof periodStart>[0], tz: string, now: string) => periodStart(period, tz, new Date(now))?.toISOString() ?? null;
  // 20:00 UTC on 1 January is already 2 January in India, where midnight is 18:30 UTC.
  const now = '2027-01-01T20:00:00Z';
  assert.equal(at('all', 'Asia/Kolkata', now), null);
  assert.equal(at('week', 'Asia/Kolkata', now), '2026-12-25T18:30:00.000Z');
  assert.equal(at('1m', 'Asia/Kolkata', now), '2026-12-01T18:30:00.000Z');
  assert.equal(at('2m', 'Asia/Kolkata', now), '2026-11-01T18:30:00.000Z');
  assert.equal(at('6m', 'Asia/Kolkata', now), '2026-07-01T18:30:00.000Z');
  assert.equal(at('1y', 'Asia/Kolkata', now), '2026-01-01T18:30:00.000Z');
  assert.equal(at('1m', 'UTC', '2027-03-31T10:00:00Z'), '2027-02-28T00:00:00.000Z', 'a shorter month');
  assert.equal(at('1m', 'America/New_York', '2027-04-02T12:00:00Z'), '2027-03-02T05:00:00.000Z', 'before the clocks changed');
});

// ------------------------------------------------------------------------------------ the API

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
let photo: Buffer;
let photos: Buffer[];
const cookies: Record<'alice' | 'bob' | 'minor' | 'admin' | 'ageless', string> = {} as never;

async function call(method: string, path: string, body?: unknown, cookie: string | undefined = cookies.alice) {
  const form = body instanceof FormData;
  const res = await fetch(`${baseUrl}/api/calculations${path}`, { method, headers: { ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : form ? body : JSON.stringify(body) });
  const json = (res.headers.get('content-type') ?? '').includes('json') ? ((await res.json()) as any) : null;
  return { status: res.status, data: json?.data, meta: json?.meta, code: json?.error?.code as string | undefined, message: json?.error?.message as string | undefined, headers: res.headers, bytes: json ? null : Buffer.from(await res.arrayBuffer()) };
}
/** A different photo each time: the same one is read only once. */
const nextPhoto = () => (photo = photos.pop()!);
const bill = (data: Buffer = nextPhoto(), name = 'bill.jpg', type = 'image/jpeg', fields: Record<string, string> = {}) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('bill', new Blob([new Uint8Array(data)], { type }), name);
  return form;
};
const reads = (r: BillReply | (() => Promise<unknown>)) => setBillReaders([provider('test', typeof r === 'function' ? r : async () => r)]);
/** Scans a bill and waits for the reading. */
async function scan(r: BillReply | (() => Promise<unknown>), fields = {}) {
  reads(r);
  const res = await call('POST', '/scan', bill(undefined, 'bill.jpg', 'image/jpeg', fields));
  assert.equal(res.status, 201, res.message);
  await flushBackgroundTasks();
  return (await call('GET', `/${res.data.id}`)).data;
}
const stored = (key: string) => fs.existsSync(`${env.localStorageRoot}/${key}`);

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const passwordHash = await bcrypt.hash('x', 4);
  for (const [name, age, role] of [['alice', 18, 'user'], ['bob', 40, 'user'], ['minor', 17, 'user'], ['admin', null, 'admin'], ['ageless', null, 'user']] as const) {
    const email = `${name}@example.com`;
    const user = await User.create({ name, email, role, passwordHash, ...(age ? { age } : {}) });
    cookies[name] = `${env.COOKIE_NAME}=${signSessionToken({ sub: user._id.toString(), role, email, name, tokenVersion: 0 })}`;
  }
  photos = await Promise.all(Array.from({ length: 80 }, (_, i) => sharp({ create: { width: 300 + i, height: 400, channels: 3, background: '#eee' } }).withExif({ IFD0: { Copyright: 'SECRET-PLACE' } }).jpeg().toBuffer()));
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(() => {
  for (const ip of ['127.0.0.1', '::ffff:127.0.0.1', '::1']) apiRateLimiter.resetKey(ip);
});
after(async () => {
  setBillReaders(null);
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
  fs.rmSync(env.localStorageRoot, { recursive: true, force: true });
});

test('18 and over only, on every endpoint; administrators are not limited', async () => {
  const id = 'a'.repeat(24);
  const endpoints: Array<[string, string]> = [['GET', '/'], ['POST', '/'], ['POST', '/scan'], ...(['GET', 'PATCH', 'DELETE'] as const).map((m): [string, string] => [m, `/${id}`]), ...['restore', 'bill', 'process', 'recalculate', 'complete', 'duplicate', 'archive', 'unarchive', 'items', `items/${id}/restore`].map((p): [string, string] => ['POST', `/${id}/${p}`]), ['GET', `/${id}/file`], ['DELETE', `/${id}/permanent`], ['PATCH', `/${id}/items/${id}`], ['DELETE', `/${id}/items/${id}`], ['DELETE', `/${id}/items/${id}/permanent`]];
  for (const [method, path] of endpoints) {
    assert.equal((await call(method, path, undefined, cookies.minor)).status, 403, `17: ${method} ${path}`);
    assert.equal((await call(method, path, undefined, '')).status, 401, `signed out: ${method} ${path}`);
  }
  assert.equal((await call('GET', '/?age=18', undefined, cookies.minor)).status, 403);
  assert.deepEqual([(await call('GET', '/', undefined, cookies.ageless)).status, (await call('GET', '/')).status, (await call('GET', '/', undefined, cookies.admin)).status], [403, 200, 200]);
});

test('scan → review → correct → save, with the bill’s own total compared', async () => {
  const calc = await scan(
    reply(
      [row('Milk 2 x 60', { name: 'Milk', quantity: '2', unitPrice: '60' }), row('Bread ? 50', { name: 'Bread', quantity: '1', unitPrice: '50' }), row('Sugar 1 x 40', { name: 'Sugar', quantity: '1', unitPrice: '40', priceConfidence: 'low' })],
      { shopName: 'Sharma Store', grandTotal: { line: 'Total 500', amount: '500', confidence: 'high' } },
    ),
  );
  assert.deepEqual([calc.status, calc.title, calc.processing], ['needs_review', 'Sharma Store', { step: 'done', error: null }]);
  assert.deepEqual(calc.items.map((i: any) => [i.name, i.quantity, i.unitPriceMinor, i.totalMinor, i.state]), [['Milk', '2', 6000, 12000, 'ok'], ['Bread', null, 5000, null, 'missing'], ['Sugar', '1', 4000, 4000, 'check']]);
  assert.deepEqual([calc.totals.grandTotalMinor, calc.totals.missing, calc.totals.toCheck, calc.totals.receipt], [16000, 1, 1, 'incomplete']);
  const [, bread, sugar] = calc.items;

  assert.deepEqual([(await call('POST', `/${calc.id}/complete`, {})).code], ['ITEMS_MISSING']);
  for (const [body, code] of [[{ quantity: '0' }, 'INVALID_QUANTITY'], [{ quantity: 'two' }, 'INVALID_QUANTITY'], [{ price: '-4' }, 'INVALID_PRICE'], [{ price: '1.999' }, 'INVALID_PRICE'], [{ name: ' ' }, 'INVALID_NAME']] as const) {
    const res = await call('PATCH', `/${calc.id}/items/${bread.id}`, body);
    assert.deepEqual([res.status, res.code], [400, code]);
  }
  // Totals in a request are ignored: the server works them out.
  const edited = (await call('PATCH', `/${calc.id}/items/${bread.id}`, { quantity: '3', totalMinor: 1, grandTotalMinor: 1 })).data;
  assert.deepEqual([edited.totals.grandTotalMinor, edited.totals.receipt, edited.items[1].state], [31000, 'mismatch', 'ok']);

  assert.equal((await call('POST', `/${calc.id}/complete`, { confirm: true })).code, 'BUYER_REQUIRED');
  assert.deepEqual((await call('PATCH', `/${calc.id}`, { buyerName: ' Ramesh ' })).data.buyerName, 'Ramesh');
  assert.deepEqual([(await call('POST', `/${calc.id}/complete`, {})).code], ['NEEDS_CONFIRMATION']);
  await call('PATCH', `/${calc.id}/items/${sugar.id}`, {});
  assert.equal((await call('POST', `/${calc.id}/complete`, {})).status, 409, 'the total still doesn’t match');
  const matched = (await call('PATCH', `/${calc.id}`, { extraCharges: '190' })).data;
  assert.deepEqual([matched.totals.subtotalMinor, matched.totals.grandTotalMinor, matched.totals.receipt, matched.totals.toCheck], [31000, 50000, 'match', 0]);
  assert.equal((await call('POST', `/${calc.id}/complete`, {})).data.status, 'completed');
  assert.equal((await call('GET', `/${calc.id}`)).data.totals.grandTotalMinor, 50000, 'still there on the next visit');
  assert.equal((await call('PATCH', `/${calc.id}`, { buyerName: '' })).code, 'BUYER_REQUIRED', 'a saved list keeps its buyer');
  assert.equal((await call('PATCH', `/${calc.id}`, { buyerName: 'x'.repeat(81) })).status, 400);
  assert.equal((await call('POST', `/${calc.id}/recalculate`)).data.totals.grandTotalMinor, 50000);
  assert.equal((await call('PATCH', `/${calc.id}`, { discount: '9999' })).code, 'DISCOUNT_TOO_BIG');
});

test('by hand: 310, decimals, delete, restore and delete for good', async () => {
  const { id, title, status } = (await call('POST', '/', { tz: 'Asia/Kolkata' })).data;
  assert.match(title, /^Bill - \d\d [A-Z][a-z]{2} \d{4}$/);
  assert.equal(status, 'draft');
  assert.equal((await call('POST', `/${id}/complete`, {})).code, 'NO_ITEMS');
  let calc: any;
  for (const [name, quantity, price] of [['Milk', '2', '60'], ['Bread', '3', '50'], ['Sugar', 1, 40]]) calc = (await call('POST', `/${id}/items`, { name, quantity, price })).data;
  assert.equal(calc.totals.grandTotalMinor, 31000);
  calc = (await call('POST', `/${id}/items`, { name: 'Rice', quantity: '1.5', unit: 'kg', price: '120.50' })).data;
  assert.equal(calc.totals.grandTotalMinor, 49075);
  assert.equal((await call('POST', `/${id}/items`, { name: '', quantity: '1', price: '5' })).code, 'INVALID_NAME');

  const rice = calc.items[3].id;
  assert.equal((await call('DELETE', `/${id}/items/${rice}/permanent`)).status, 404, 'never in one step');
  calc = (await call('DELETE', `/${id}/items/${rice}`)).data;
  assert.deepEqual([calc.totals.grandTotalMinor, calc.itemCount, calc.deletedItems.map((i: any) => i.name)], [31000, 3, ['Rice']]);
  assert.equal((await call('GET', '/?search=rice')).data.length, 0, 'a deleted item is not found');
  calc = (await call('POST', `/${id}/items/${rice}/restore`)).data;
  assert.deepEqual([calc.totals.grandTotalMinor, calc.deletedItems.length, calc.items[3].name], [49075, 0, 'Rice']);
  await call('DELETE', `/${id}/items/${rice}`);
  calc = (await call('DELETE', `/${id}/items/${rice}/permanent`)).data;
  assert.deepEqual([calc.deletedItems.length, calc.totals.grandTotalMinor], [0, 31000]);
});

test('edits made at the same moment all count', async () => {
  const { id } = (await call('POST', '/', { title: 'Together' })).data;
  const results = await Promise.all([1, 2, 3, 4].map((n) => call('POST', `/${id}/items`, { name: `Item ${n}`, quantity: '1', price: String(n) })));
  assert.deepEqual(results.map((r) => r.status), [201, 201, 201, 201]);
  assert.equal((await call('GET', `/${id}`)).data.totals.grandTotalMinor, 1000);
});

test('a bill that can’t be read says so, keeps the photo, and can be tried again or entered by hand', async () => {
  const calc = await scan(reply([], { readable: false }), { title: 'Blurry' });
  assert.deepEqual([calc.status, calc.processing, calc.items.length, calc.file.kind], ['draft', { step: 'failed', error: 'unreadable' }, 0, 'image']);
  assert.equal((await call('POST', `/${calc.id}/items`, { name: 'Typed', quantity: '1', price: '10' })).status, 201);
  reads(MILK);
  assert.equal((await call('POST', `/${calc.id}/process`)).data.status, 'processing');
  await flushBackgroundTasks();
  let now = (await call('GET', `/${calc.id}`)).data;
  assert.deepEqual([now.title, now.items.map((i: any) => i.name)], ['Blurry', ['Typed', 'Milk']]);
  // Another photo: what the first one gave is replaced; typed items stay; the old photo goes.
  const oldKey = (await Calculation.findById(calc.id))!.file!.storageKey;
  assert.ok(stored(oldKey));
  reads(reply([row('Eggs 6 x 7', { name: 'Eggs', quantity: '6', unitPrice: '7' })]));
  assert.equal((await call('POST', `/${calc.id}/bill`, bill())).status, 200);
  await flushBackgroundTasks();
  now = (await call('GET', `/${calc.id}`)).data;
  assert.deepEqual([now.items.map((i: any) => i.name), now.deletedItems.map((i: any) => i.name), now.totals.grandTotalMinor], [['Typed', 'Eggs'], ['Milk'], 5200], 'what was read before waits in Deleted Items');
  assert.ok(!stored(oldKey));

  const failed = await scan(() => Promise.reject(new AiProviderError('upstream', 'secret upstream text')));
  assert.deepEqual(failed.processing, { step: 'failed', error: 'busy' });
  setBillReaders([]);
  const none = (await call('POST', '/scan', bill())).data;
  await flushBackgroundTasks();
  assert.equal((await call('GET', `/${none.id}`)).data.processing.error, 'unavailable');
});

test('the same photo gives the same result every time, and a written line amount is always in the total', async () => {
  const lines = (milk: string) => reply([row('4 Rajshree 1400', { name: 'Rajshree', quantity: '4', lineAmount: '1400' }), row('Patel 200', { name: 'Patel', lineAmount: '200', quantityConfidence: 'unreadable' }), row(`1 Dairy Milk ${milk}`, { name: 'Dairy Milk', quantity: '1', lineAmount: milk, corrected: 'amount' })]);
  const photo = async (shade: string) => {
    const form = new FormData();
    form.append('bill', new Blob([await sharp({ create: { width: 33, height: 21, channels: 3, background: shade } }).jpeg().toBuffer()]), 'bill.jpg');
    return form;
  };
  const upload = async (path: string, r: BillReply, shade = '#abc', cookie = cookies.alice) => {
    reads(r);
    const { id } = (await call('POST', path, await photo(shade), cookie)).data;
    await flushBackgroundTasks();
    return (await call('GET', `/${id}`, undefined, cookie)).data;
  };
  const first = await upload('/scan', lines('110'));
  assert.deepEqual([first.totals.grandTotalMinor, first.totals.missing, first.totals.toCheck, first.totals.receipt], [171000, 0, 2, null]);
  assert.deepEqual(first.items.map((i: any) => [i.totalMinor, i.state, i.corrected]), [[140000, 'ok', false], [20000, 'check', false], [11000, 'check', true]]);
  assert.equal(JSON.stringify(first).includes('hash'), false);

  const again = await upload('/scan', lines('100'));
  assert.equal(again.totals.grandTotalMinor, 171000, 'not read anew, so it can’t come out differently');
  const corrected = (await call('PATCH', `/${first.id}/items/${first.items[2].id}`, { price: '120' })).data;
  assert.equal(corrected.totals.grandTotalMinor, 172000);
  const same = await upload(`/${first.id}/bill`, lines('100'));
  assert.deepEqual([same.totals.grandTotalMinor, same.items.length, same.deletedItems.length], [172000, 3, 0], 'the user’s correction stays');

  const other = await upload(`/${first.id}/bill`, lines('90'), '#123');
  assert.deepEqual([other.totals.grandTotalMinor, other.items.length, other.deletedItems.map((i: any) => i.name)], [169000, 3, ['Rajshree', 'Patel', 'Dairy Milk']], 'every item read before is kept aside, none is lost');
  const theirs = await upload('/scan', lines('100'), '#abc', cookies.bob);
  assert.equal(theirs.totals.grandTotalMinor, 170000, 'one user’s reading is never used for another');
  await Calculation.deleteOne({ _id: theirs.id });
});

test('while a bill is being read there are no figures and no edits; a reading that died is reported', async () => {
  const answers: Array<(r: BillReply) => void> = [];
  reads(() => new Promise((resolve) => answers.push(resolve)));
  const { id, totals, grandTotalMinor, status } = (await call('POST', '/scan', bill())).data;
  assert.deepEqual([status, totals, grandTotalMinor], ['processing', null, null]);
  assert.equal((await call('POST', `/${id}/items`, { name: 'x', quantity: '1', price: '1' })).status, 409);
  await Calculation.updateOne({ _id: id }, { $set: { 'processing.startedAt': new Date(Date.now() - 10 * 60_000) } });
  assert.deepEqual((await call('GET', `/${id}`)).data.processing, { step: 'failed', error: 'failed' });
  answers.forEach((answer) => answer(MILK));
  await flushBackgroundTasks();
  assert.equal((await call('GET', `/${id}`)).data.items.length, 0, 'an answer that comes after all is ignored');
});

test('uploads: only real, readable files of the accepted kinds, and nothing left behind', async () => {
  reads(MILK);
  const before = await Calculation.countDocuments();
  const files = () => fs.readdirSync(env.tmpDir).filter((f) => f.startsWith('bill-')).length;
  const cases: Array<[FormData, number, string]> = [
    [bill(Buffer.from('hello'), 'notes.txt', 'text/plain'), 400, 'UNSUPPORTED_FILE'],
    [bill(Buffer.from('MZ'), 'virus.exe', 'image/jpeg'), 400, 'UNSUPPORTED_FILE'],
    [bill(Buffer.alloc(0)), 400, 'EMPTY_FILE'],
    [bill(Buffer.from('not a picture at all')), 400, 'INVALID_FILE_CONTENT'],
    [bill(photo.subarray(0, 200)), 400, 'CORRUPT_FILE'],
    [bill(Buffer.alloc(4 * 1024 * 1024 + 1, 1)), 413, 'FILE_TOO_LARGE'],
    [new FormData(), 400, 'NO_FILE'],
  ];
  for (const [form, status, code] of cases) {
    const res = await call('POST', '/scan', form);
    assert.deepEqual([res.status, res.code], [status, code], code);
  }
  assert.equal(await Calculation.countDocuments(), before);
  for (const [format, type] of [['png', 'image/png'], ['webp', 'image/webp']] as const) {
    assert.equal((await call('POST', '/scan', bill(await sharp(photo)[format]().toBuffer(), `b.${format}`, type))).status, 201, format);
  }
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\nxref\n0 1\n0000000000 65535 f \ntrailer<</Root 1 0 R/Size 3>>\nstartxref\n100\n%%EOF');
  assert.deepEqual((await call('POST', '/scan', bill(pdf, 'bill.pdf', 'application/pdf'))).data.file.kind, 'pdf');
  await flushBackgroundTasks();
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(files(), 0);
});

test('private: nobody else, administrators included, reaches a calculation, its items or its photo', async () => {
  const calc = await scan(MILK, { title: 'Alice only' });
  const item = calc.items[0].id;
  for (const cookie of [cookies.bob, cookies.admin]) {
    for (const [method, path, body] of [['GET', ''], ['PATCH', '', { title: 'x' }], ['DELETE', ''], ['POST', '/restore'], ['DELETE', '/permanent'], ['GET', '/file'], ['POST', '/process'], ['POST', '/recalculate'], ['POST', '/complete', {}], ['POST', '/duplicate'], ['POST', '/archive'], ['POST', '/unarchive'], ['POST', '/items', { name: 'x', quantity: '1', price: '1' }], ['PATCH', `/items/${item}`, { price: '1' }], ['DELETE', `/items/${item}`], ['POST', `/items/${item}/restore`], ['DELETE', `/items/${item}/permanent`]] as Array<[string, string, unknown?]>) {
      assert.equal((await call(method, `/${calc.id}${path}`, body, cookie)).status, 404, `${method} ${path}`);
    }
    assert.equal((await call('POST', `/${calc.id}/bill`, bill(), cookie)).status, 404);
    assert.equal((await call('GET', '/?search=alice', undefined, cookie)).data.length, 0);
  }
  // An owner named in a request changes nothing.
  const bob = (await User.findOne({ email: 'bob@example.com' }))!._id;
  const mine = (await call('POST', '/', { title: 'Mine', ownerId: bob, userId: bob })).data;
  assert.equal((await call('GET', `/${mine.id}`, undefined, cookies.bob)).status, 404);

  const file = await call('GET', `/${calc.id}/file`);
  assert.deepEqual([file.status, file.headers.get('content-type'), file.headers.get('cache-control')], [200, 'image/jpeg', 'private, no-store']);
  assert.ok(!file.bytes!.includes('SECRET-PLACE'), 'camera data is not kept');
  assert.doesNotMatch(JSON.stringify((await call('GET', `/${calc.id}`)).data), /storageKey|ownerId|calculations\//);
  assert.equal(await Media.countDocuments(), 0, 'bills are not part of the media library');
  assert.equal(await ActivityLog.countDocuments({ message: /Alice only|Milk/ }), 0);
  const stats = (await (await fetch(`${baseUrl}/api/admin/calculations/stats`, { headers: { cookie: cookies.admin } })).json()) as any;
  assert.deepEqual(Object.values(stats.data).map((v) => typeof v), Array(5).fill('number'));
  assert.equal((await fetch(`${baseUrl}/api/admin/calculations/stats`, { headers: { cookie: cookies.alice } })).status, 403);
});

test('list: search by title, item and date; archive, duplicate, Trash and back', async () => {
  const list = async (query: string) => (await call('GET', `/?${query}`, undefined, cookies.bob)).data.map((c: any) => c.title).sort();
  const make = async (title: string, item: string) => {
    const { id } = (await call('POST', '/', { title }, cookies.bob)).data;
    await call('POST', `/${id}/items`, { name: item, quantity: '2', price: '30' }, cookies.bob);
    return id as string;
  };
  const grocery = await make('Grocery Bill', 'Amul Milk');
  const home = await make('Home (Items)', 'Broom');
  // 31 Dec 20:00 UTC is already 1 January in India.
  await Calculation.collection.updateOne({ _id: new mongoose.Types.ObjectId(home) }, { $set: { createdAt: new Date('2026-12-31T20:00:00Z') } });
  await Calculation.collection.updateOne({ _id: new mongoose.Types.ObjectId(grocery) }, { $set: { createdAt: new Date('2026-06-10T10:00:00Z') } });
  assert.deepEqual(await list('search=milk'), ['Grocery Bill']);
  assert.deepEqual(await list('search=GROCERY'), ['Grocery Bill']);
  assert.deepEqual(await list(`search=${encodeURIComponent('(items)')}`), ['Home (Items)'], 'taken literally, not as a pattern');
  assert.deepEqual(await list('search=January&tz=Asia/Kolkata'), ['Home (Items)']);
  assert.deepEqual(await list('search=January&tz=UTC'), []);
  assert.deepEqual(await list('search=10%20Jun%202026'), ['Grocery Bill']);
  assert.deepEqual(await list('search=nothing'), []);

  const copy = (await call('POST', `/${grocery}/duplicate`, undefined, cookies.bob)).data;
  assert.deepEqual([copy.title, copy.totals.grandTotalMinor, copy.file, copy.status], ['Grocery Bill (copy)', 6000, null, 'draft']);
  await call('PATCH', `/${grocery}`, { buyerName: 'Suresh Kumar', sellerName: 'My Shop' }, cookies.bob);
  assert.deepEqual([await list('search=suresh'), await list('search=my%20shop')], [['Grocery Bill'], ['Grocery Bill']]);
  await call('POST', `/${grocery}/complete`, {}, cookies.bob);
  assert.deepEqual(await list('view=completed'), ['Grocery Bill']);
  assert.equal((await call('POST', `/${grocery}/archive`, undefined, cookies.bob)).data.status, 'archived');
  assert.equal((await call('PATCH', `/${grocery}`, { title: 'x' }, cookies.bob)).status, 409);
  assert.deepEqual([await list(''), await list('view=archived')], [['Grocery Bill (copy)', 'Home (Items)'], ['Grocery Bill']]);
  assert.equal((await call('POST', `/${grocery}/unarchive`, undefined, cookies.bob)).data.status, 'completed');

  assert.equal((await call('DELETE', `/${home}/permanent`, undefined, cookies.bob)).status, 409, 'Trash comes first');
  await call('DELETE', `/${home}`, undefined, cookies.bob);
  assert.deepEqual([await list('view=trash'), (await list('')).includes('Home (Items)')], [['Home (Items)'], false]);
  await call('POST', `/${home}/restore`, undefined, cookies.bob);
  assert.ok((await list('')).includes('Home (Items)'));
});

test('bill lists: newest upload first, by period; “last edited” moves only when the user edits', async () => {
  await Calculation.deleteMany({ ownerId: (await User.findOne({ email: 'bob@example.com' }))!._id });
  const bob = (method: string, path: string, body?: unknown) => call(method, path, body, cookies.bob);
  const ids: Record<string, string> = {};
  const DAY = 86_400_000;
  for (const [title, days] of [['today', 0], ['5 days', 5], ['20 days', 20], ['45 days', 45], ['150 days', 150], ['300 days', 300], ['500 days', 500]] as const) {
    ids[title] = (await bob('POST', '/', { title })).data.id;
    await Calculation.collection.updateOne({ _id: new mongoose.Types.ObjectId(ids[title]) }, { $set: { createdAt: new Date(Date.now() - days * DAY) } });
  }
  const list = async (query: string) => (await bob('GET', `/?tz=Asia/Kolkata&${query}`)).data.map((c: any) => c.title);
  const all = ['today', '5 days', '20 days', '45 days', '150 days', '300 days', '500 days'];
  assert.deepEqual(await list(''), all, 'without a period, everything however old');
  for (const [period, count] of [['week', 2], ['1m', 3], ['2m', 4], ['6m', 5], ['1y', 6]] as const) assert.deepEqual(await list(`period=${period}`), all.slice(0, count), period);
  assert.equal((await bob('GET', '/?period=3d')).status, 400);

  const id = ids['500 days']!;
  const edited = async () => (await bob('GET', `/${id}`)).data.editedAt;
  assert.equal(await edited(), null, 'never edited');
  const first = (await bob('POST', `/${id}/items`, { name: 'Milk', quantity: '1', price: '5' })).data.editedAt;
  assert.ok(first);
  await Calculation.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { buyerName: 'Ramesh' } });
  assert.equal((await bob('POST', `/${id}/complete`, {})).status, 200);
  await bob('POST', `/${id}/archive`);
  await bob('POST', `/${id}/unarchive`);
  await bob('DELETE', `/${id}`);
  await bob('POST', `/${id}/restore`);
  assert.equal(await edited(), first, 'saving, archiving, deleting and restoring are not edits');
  assert.deepEqual(await list(''), all, 'and nothing changes its place in the list');
  // A bill from before edits were recorded.
  await Calculation.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $unset: { editedAt: '' } });
  const before = await edited();
  assert.ok(before);
  assert.equal((await bob('DELETE', `/${id}`)).data.editedAt, before, 'deleting an older bill is not an edit either');
});

test('the seller is typed once: the next bill starts with it, the buyer never', async () => {
  const { id } = (await call('POST', '/', {}, cookies.bob)).data;
  await call('PATCH', `/${id}`, { buyerName: 'Ramesh', sellerName: 'My Shop' }, cookies.bob);
  const next = (await call('POST', '/', {}, cookies.bob)).data;
  assert.deepEqual([next.sellerName, next.buyerName], ['My Shop', '']);
  const copy = (await call('POST', `/${id}/duplicate`, undefined, cookies.bob)).data;
  assert.deepEqual([copy.sellerName, copy.buyerName], ['My Shop', 'Ramesh']);
  assert.notEqual((await call('POST', '/', {})).data.sellerName, 'My Shop', 'not in someone else’s');
});

test('deleting for good removes the photo too; scans are limited per account', async () => {
  const calc = await scan(MILK);
  const key = (await Calculation.findById(calc.id))!.file!.storageKey;
  assert.ok(stored(key));
  await call('DELETE', `/${calc.id}`);
  assert.ok(stored(key), 'not while it can be restored');
  assert.equal((await call('DELETE', `/${calc.id}/permanent`)).status, 200);
  assert.ok(!stored(key));
  assert.equal((await call('GET', `/${calc.id}`)).status, 404);

  const alice = (await User.findOne({ email: 'alice@example.com' }))!.id as string;
  await billScanRateLimiter.resetKey(alice);
  let limited = 0;
  for (let i = 0; i < 41; i++) if ((await call('POST', '/scan', new FormData())).status === 429) limited++;
  assert.equal(limited, 1);
});
