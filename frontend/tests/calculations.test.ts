/** Smart Calculation on the frontend: how amounts and advice read, what may be uploaded, and that the browser does its sums with the server's own code. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as browserMoney from 'media-tool-backend/calculationMoney';
import * as serverMoney from '../../backend/src/services/calculations/money';
import { type Calculation, type CalculationItem } from '../lib/api/calculations';
import { isNavItemActive, liveNavItems, USER_NAV_GROUPS } from '../components/admin/navItems';
import { userCrumbs } from '../lib/admin/breadcrumbs';
import { billPath } from '../lib/calculations/paths';
import { billText } from '../lib/calculations/copy';
import { dayLabel, formatMoney, fullDateTime, itemAdvice, moneyInput, recentDateTime } from '../lib/calculations/format';
import { MAX_UPLOAD_BYTES, billProblem } from '../lib/calculations/photo';

const item = (over: Partial<CalculationItem>): CalculationItem => ({ id: '1', name: 'Milk', quantity: '2', unit: '', unitPriceMinor: 6000, totalMinor: 12000, state: 'ok', unclear: [], corrected: false, checked: false, source: 'scan', billText: '', billAmountMinor: null, ...over });

test('amounts', () => {
  assert.deepEqual([47500, 12050, 124500000, 5, 0].map((n) => formatMoney(n, 'INR')), ['₹475', '₹120.50', '₹12,45,000', '₹0.05', '₹0']);
  for (const minor of [0, 5, 50, 12050, 47500]) assert.equal(browserMoney.parseMoney(moneyInput(minor)), minor, String(minor));
});

test('the preview total and the saved total come from the same code, and the limits agree', () => {
  for (const [q, p] of [['1.5', '120.50'], ['0.333', '9.99'], ['3', '33.33'], ['½', '45'], ['99999.999', '999999.99']]) {
    const total = (m: typeof serverMoney) => m.lineTotal(m.parseQuantity(q!)!, m.parseMoney(p!)!);
    assert.equal(total(browserMoney), total(serverMoney), `${q} × ${p}`);
  }
  // Read, not imported: the server's upload code needs its environment to load.
  const limit = /MAX_BILL_BYTES = (\d+) \* 1024 \* 1024/.exec(readFileSync(join(__dirname, '..', '..', 'backend', 'src', 'middleware', 'billUpload.ts'), 'utf8'))!;
  assert.equal(MAX_UPLOAD_BYTES, Number(limit[1]) * 1024 * 1024);
});

test('what to do about an item is said in plain words', () => {
  assert.equal(itemAdvice(item({}), 'INR'), '');
  assert.equal(itemAdvice(item({ state: 'missing', quantity: null, totalMinor: null }), 'INR'), 'We couldn’t read the quantity. Please fill it in.');
  assert.equal(itemAdvice(item({ state: 'missing', name: '', quantity: null, unitPriceMinor: null, totalMinor: null, billAmountMinor: 10000 }), 'INR'), 'We couldn’t read the name, quantity and price. Please fill it in.');
  assert.equal(itemAdvice(item({ state: 'check', quantity: null, unitPriceMinor: null, totalMinor: 20000, billAmountMinor: 20000, unclear: ['quantity', 'price'] }), 'INR'), 'We couldn’t read the quantity and price. The ₹200 on the bill is counted.');
  assert.equal(itemAdvice(item({ state: 'check', corrected: true, unclear: ['price'] }), 'INR'), 'A number here was changed by hand on the bill. Please check it.');
  assert.equal(itemAdvice(item({ state: 'check', unclear: ['price'] }), 'INR'), 'Please check the price.');
  assert.equal(itemAdvice(item({ state: 'check', billAmountMinor: 13000 }), 'INR'), 'The bill shows ₹130 for this line. Please check the quantity and price.');
});

test('files are refused with a reason before anything is sent', () => {
  for (const name of ['a.jpg', 'a.JPEG', 'a.png', 'a.webp', 'a.pdf']) assert.equal(billProblem({ name, size: 10 }), null, name);
  assert.match(billProblem({ name: 'a.docx', size: 10 })!, /JPG, PNG or WebP/);
  assert.match(billProblem({ name: 'a.jpg', size: 0 })!, /empty/);
  assert.match(billProblem({ name: 'a.pdf', size: MAX_UPLOAD_BYTES + 1 })!, /too big/);
  assert.equal(billProblem({ name: 'phone.jpg', size: 12 * 1024 * 1024 }), null, 'a phone photo is made smaller instead');
});

test('days', () => {
  const now = new Date(2027, 0, 1, 0, 30);
  assert.deepEqual([new Date(2027, 0, 1, 0, 5), new Date(2026, 11, 31, 23, 50), new Date(2026, 11, 12)].map((d) => dayLabel(d.toISOString(), now)), ['Today', 'Yesterday', '12 Dec 2026']);
});

test('a bill’s dates: day, date and time', () => {
  const iso = new Date(2027, 0, 2, 15, 5).toISOString();
  assert.deepEqual([fullDateTime(iso), recentDateTime(iso, new Date(2027, 0, 2, 20))], ['Sat, 2 Jan 2027, 3:05 pm', 'Today, 3:05 pm']);
});

test('the copied list has the date, the names that are given, every item and the total', () => {
  const calc = { title: 'Bill 1', createdAt: new Date(2027, 0, 2, 15, 5).toISOString(), buyerName: 'Ramesh', sellerName: 'My Shop', currency: 'INR', discountMinor: 1000, extraChargesMinor: 0, items: [item({ unit: 'kg' }), item({ name: 'Patel', quantity: null, unitPriceMinor: null, totalMinor: 20000 })], totals: { subtotalMinor: 32000, grandTotalMinor: 31000, missing: 0 } } as unknown as Calculation;
  const rule = '-'.repeat(30);
  assert.equal(billText(calc), ['Bill 1', 'Date: Sat, 2 Jan 2027', 'Seller: My Shop', 'Buyer: Ramesh', rule, '1. Milk: 2 kg × ₹60 = ₹120', '2. Patel: ₹200', rule, 'Total items: 2', 'Subtotal: ₹320', 'Discount: − ₹10', 'TOTAL: ₹310'].join('\n'));
  assert.doesNotMatch(billText({ ...calc, buyerName: '', sellerName: '' }), /Buyer|Seller/);
});

test('each bill page lights its own entry in the menu, and a bill belongs to Uploaded Bills', () => {
  const lit = (path: string) => liveNavItems(USER_NAV_GROUPS).filter((i) => isNavItemActive(path, i.href, i.exact, i.except)).map((i) => i.label);
  assert.deepEqual(['/calculations', '/calculations/bills', billPath('abc'), '/calculations/saved', '/calculations/trash'].map(lit), [['Upload Bill'], ['Uploaded Bills'], ['Uploaded Bills'], ['Saved Lists'], ['Deleted Bills']]);
  assert.deepEqual(userCrumbs(billPath('abc')).map((c) => c.label), ['Library', 'Smart Calculation', 'Uploaded Bills', 'Bill']);
});

test('the module adds no shadows and holds no sample bills', () => {
  const dir = join(__dirname, '..', 'components', 'calculations');
  for (const file of readdirSync(dir)) assert.doesNotMatch(readFileSync(join(dir, file), 'utf8'), /shadow-|Kirana|Sharma/, file);
});
