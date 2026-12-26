import test from 'node:test';
import assert from 'node:assert/strict';
import type { CategoryOption } from '../lib/api/knowledge';
import { addDays, addMonths, displayDay, isDay, parseDay, weeksOf, withSlashes } from '../lib/knowledge/calendar';
import { searchCategories } from '../lib/knowledge/categorySearch';
import { addPicture, makeCover, pictureKey, removePicture } from '../lib/knowledge/pictures';

test('historical dates: typed day first, shown the same way, impossible ones refused', () => {
  for (const [typed, day] of [['06/08/1945', '1945-08-06'], ['6-8-1945', '1945-08-06'], ['10051857', '1857-05-10'], ['21/04/1526', '1526-04-21'], ['12.10.1492', '1492-10-12'], ['01/07/0326', '0326-07-01'], ['29/02/2000', '2000-02-29']]) assert.equal(parseDay(typed), day, typed);
  for (const bad of ['', '06/08', '06/08/45', '31/02/1945', '29/02/1900', '12/13/1945', '00/01/1945', '01/01/0000']) assert.equal(parseDay(bad), null, bad);
  assert.equal(displayDay('1945-08-06'), '06/08/1945');
  assert.equal(displayDay('06/0'), '06/0', 'something unfinished stays as typed');
  assert.equal(isDay('1945-02-30'), false);
});

test('slashes are added while typing, never while deleting', () => {
  let text = '';
  for (const c of '06081945') text = withSlashes(text, text + c);
  assert.equal(text, '06/08/1945');
  assert.equal(withSlashes('06/', '06//'), '06/', 'a typed slash is not doubled');
  assert.equal(withSlashes('06/', '06'), '06');
});

test('the calendar: weeks start on Sunday, and moving crosses months, years and centuries', () => {
  const august = weeksOf(1945, 8);
  assert.deepEqual(august[0], [null, null, null, '1945-08-01', '1945-08-02', '1945-08-03', '1945-08-04']);
  assert.equal(august.flat().filter(Boolean).length, 31);
  assert.equal(weeksOf(50, 1)[0].filter(Boolean)[0], '0050-01-01', 'the year 50, not 1950');
  assert.equal(addDays('1899-12-31', 1), '1900-01-01');
  assert.equal(addMonths('1945-01-31', 1), '1945-02-28');
  assert.equal(addMonths('1945-01-31', -12), '1944-01-31');
  assert.equal(addDays('0001-01-01', -1), '0001-01-01', 'never before the year 1');
});

test('category search: any case, by word, stem or related word, best first, no duplicates', () => {
  const option = (name: string, keywords = ''): CategoryOption => ({ id: null, name, description: '', isEnabled: true, keywords });
  const all = [option('Haldighati'), option('Wars & Battles'), option('Indian History'), option('Scientists'), option('Inventions & Discoveries', 'science'), option('Independence & Freedom'), option('Science'), option('World Wars'), option('War History'), option('science'), option('Music & Culture')];
  const found = (q: string) => searchCategories(all, q).map((c) => c.name);
  assert.equal(found('').length, 10, 'everything, once');
  assert.deepEqual(found('WAR'), ['Wars & Battles', 'War History', 'World Wars']);
  assert.deepEqual(found('science'), ['Science', 'Scientists', 'Inventions & Discoveries']);
  assert.deepEqual(found('ind'), ['Indian History', 'Independence & Freedom']);
  assert.deepEqual(found('ghati'), ['Haldighati']);
  assert.deepEqual(found('zzz'), []);
});

test('pictures: up to four, never the same one twice, the first is the cover', () => {
  const picture = (n: number, page = `https://commons.wikimedia.org/${n}`) => ({ url: `/${n}.webp`, alt: '', credit: page ? { provider: '', author: '', license: '', licenseUrl: '', sourceUrl: page } : null });
  let list = [1, 2, 3].map((n) => picture(n));
  assert.equal(addPicture(list, { ...picture(9), credit: picture(2).credit }), list, 'copied again from the same page');
  list = addPicture(list, picture(4, ''));
  assert.equal(list.length, 4);
  assert.equal(addPicture(list, picture(5)), list, 'no fifth');
  assert.deepEqual(removePicture(list, pictureKey(list[1])).map((p) => p.url), ['/1.webp', '/3.webp', '/4.webp']);
  assert.deepEqual(makeCover(list, '/4.webp').map((p) => p.url), ['/4.webp', '/1.webp', '/2.webp', '/3.webp']);
});
