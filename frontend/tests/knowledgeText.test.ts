import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyBlock, type KnowledgeBlock } from '../lib/api/knowledge';
import { ADMIN_NAV_GROUPS, isNavItemActive } from '../components/admin/navItems';
import { eventWhen, timelineOf } from '../lib/knowledge/dates';
import { blocksToDoc, docToBlocks } from '../lib/knowledge/richText';

const block = (type: KnowledgeBlock['type'], over: Partial<KnowledgeBlock>): KnowledgeBlock => ({ ...emptyBlock(type), ...over });

test('a stored description goes through the editor and comes back unchanged', () => {
  const blocks = [
    block('heading', { text: 'Causes', level: 2 }),
    block('paragraph', { text: 'It began on **1 September 1939** in *Europe*, see [Commons](https://commons.wikimedia.org/).' }),
    block('paragraph', { text: 'First line\nsecond line' }),
    block('list', { items: ['One', '**Two**'], ordered: false }),
    block('list', { items: ['First', 'Second'], ordered: true }),
    block('quote', { text: 'Never again.', cite: 'A survivor' }),
    block('image', { url: 'https://example.org/a.jpg', alt: 'A', caption: 'C' }),
    block('table', { rows: [['Year', 'Event'], ['1945', 'End']] }),
    block('heading', { text: 'After', level: 3 }),
  ];
  assert.deepEqual(docToBlocks(blocksToDoc(blocks)), blocks);
});

test('characters the author typed are never read as formatting', () => {
  const typed = '2 * 3 * 4, [sic](x), **not bold** and C:\\dir';
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: typed }] }] };
  const saved = docToBlocks(doc);
  assert.deepEqual(blocksToDoc(saved), doc);
});

test('dates read as a day, a range or words; a range alone makes a two-step timeline', () => {
  const range = { eventDate: '1939-09-01T00:00:00.000Z', endDate: '1945-09-02T00:00:00.000Z', eventDateLabel: '' };
  assert.equal(eventWhen({ ...range, eventDate: '1945-08-06T00:00:00.000Z', endDate: null }), '06 August 1945');
  assert.equal(eventWhen(range), '01 September 1939 — 02 September 1945');
  assert.equal(eventWhen({ eventDate: null, endDate: null, eventDateLabel: 'c. 300 BCE' }), 'c. 300 BCE');
  assert.deepEqual(timelineOf({ ...range, timeline: [] }).map((t) => t.date), ['01 September 1939', '02 September 1945']);
  assert.deepEqual(timelineOf({ ...range, endDate: null, timeline: [] }), []);
  const own = [{ date: '1941', title: 'Pearl Harbor', description: '' }];
  assert.deepEqual(timelineOf({ ...range, timeline: own }), own);
});

test('the sidebar has three Knowledge Hub entries, and only one of them lights up at a time', () => {
  const items = ADMIN_NAV_GROUPS.find((g) => g.label === 'Knowledge Hub')!.items;
  assert.deepEqual(items.map((i) => [i.label, i.href]), [['Knowledge Articles', '/admin/knowledge'], ['Add New', '/admin/knowledge/new'], ['Drafts', '/admin/knowledge/drafts']]);
  const lit = (path: string) => items.filter((i) => isNavItemActive(path, i.href, i.exact, i.except)).map((i) => i.label);
  assert.deepEqual(lit('/admin/knowledge'), ['Knowledge Articles']);
  assert.deepEqual(lit('/admin/knowledge/abc/edit'), ['Knowledge Articles']);
  assert.deepEqual(lit('/admin/knowledge/new'), ['Add New']);
  assert.deepEqual(lit('/admin/knowledge/drafts'), ['Drafts']);
});
