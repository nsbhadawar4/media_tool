import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyBlock, type KnowledgeArticle } from '../lib/api/knowledge';
import { draftFrom, emptyDraft, previewOf, publishErrors, saveErrors, serverErrors, wrapSelection } from '../lib/knowledge/editor';

test('a new draft needs a title and a category to save; publishing needs a summary and some content', () => {
  const d = emptyDraft();
  assert.deepEqual(Object.keys(saveErrors(d)).sort(), ['category', 'title']);
  assert.deepEqual(Object.keys(publishErrors(d)).sort(), ['category', 'content', 'shortDescription', 'title']);

  const ready = { ...emptyDraft('a'.repeat(24)), title: 'World War II', shortDescription: '1939–1945', content: [{ ...emptyBlock('paragraph'), text: 'It began in 1939.' }] };
  assert.deepEqual(publishErrors(ready), {});
  assert.deepEqual(publishErrors({ ...ready, content: [emptyBlock('list')] }), { content: 'Write the article — add at least one paragraph' }, 'an empty list item is not content');
  assert.equal(saveErrors({ ...ready, sourceUrl: 'javascript:alert(1)' }).sourceUrl, 'Enter a full link starting with https://');
});

test('a saved article round-trips into the editor and its preview', () => {
  const saved: KnowledgeArticle = {
    id: '1',
    title: 'Indian Independence',
    slug: 'indian-independence',
    shortDescription: 'Freedom on 15 August 1947.',
    content: [{ ...emptyBlock('table'), rows: [['Year', 'Event'], ['1947', 'Independence']] }],
    category: { id: 'c'.repeat(24), name: 'History', slug: 'history', isEnabled: true },
    subCategory: 'India',
    coverImage: '/api/content/images/' + 'a'.repeat(32) + '.webp',
    imageAlt: 'Flag',
    imageCredit: { provider: 'Wikimedia Commons', author: 'A', license: 'CC0', licenseUrl: '', sourceUrl: '' },
    eventDate: '1947-08-15T00:00:00.000Z',
    eventDateLabel: '',
    location: 'India',
    people: ['Jawaharlal Nehru'],
    tags: ['india'],
    importantFacts: ['Partition created two nations.'],
    timeline: [{ date: '1947', title: 'Independence', description: '' }],
    source: '',
    sourceUrl: '',
    status: 'published',
    isEnabled: true,
    featured: true,
    readingMinutes: 1,
    publishedAt: null,
    archivedAt: null,
    createdAt: '',
    updatedAt: '',
  };
  const d = draftFrom(saved);
  assert.equal(d.eventDate, '1947-08-15', 'a date input value');
  assert.equal(d.category, 'c'.repeat(24));
  d.content[0].rows[1][1] = 'changed';
  assert.equal(saved.content[0].rows[1][1], 'Independence', 'editing the draft never mutates the loaded article');

  const p = previewOf({ ...d, timeline: [...d.timeline, { date: '', title: '', description: '' }] }, { name: 'History', slug: 'history' });
  assert.equal(p.timeline.length, 1, 'empty timeline rows are left out of the preview');
  assert.equal(p.eventDate, '1947-08-15T00:00:00.000Z');
});

test('server field errors map by path; selection wrapping places the markers', () => {
  assert.deepEqual(serverErrors([{ path: 'title', message: 'Enter a title' }, { path: 'title', message: 'second' }, { bad: 1 }]), { title: 'Enter a title' });
  assert.deepEqual(serverErrors(undefined), {});
  assert.deepEqual(serverErrors([{ path: 'content.2.text', message: 'Too long' }, { path: 'timeline.0.title', message: 'Too long' }]), { content: 'Block 3: Too long', timeline: 'Too long' });
  assert.deepEqual(wrapSelection('The war began', 4, 7, '**', '**', 'bold'), { value: 'The **war** began', start: 6, end: 9 });
  assert.deepEqual(wrapSelection('Hi ', 3, 3, '*', '*', 'italic text'), { value: 'Hi *italic text*', start: 4, end: 15 });
});
