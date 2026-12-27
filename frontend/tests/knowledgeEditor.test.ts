import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyBlock, type KnowledgeArticle } from '../lib/api/knowledge';
import { draftFrom, emptyDraft, isHindi, previewOf, publishErrors, saveErrors, serverErrors, wordsOf } from '../lib/knowledge/editor';

test('a new draft needs a title and a category to save; publishing needs a description, and no date', () => {
  const d = emptyDraft();
  assert.deepEqual(Object.keys(saveErrors(d)).sort(), ['category', 'title']);
  assert.deepEqual(Object.keys(publishErrors(d)).sort(), ['category', 'content', 'title']);

  const ready = { ...emptyDraft('a'.repeat(24)), title: 'World War II', eventDate: '1939-09-01', endDate: '1945-09-02', content: [{ ...emptyBlock('paragraph'), text: 'It began in 1939.' }] };
  assert.deepEqual(publishErrors(ready), {});
  assert.deepEqual(publishErrors({ ...ready, content: [emptyBlock('list')] }), { content: 'Write the description' }, 'an empty list item is not content');
  assert.deepEqual(publishErrors({ ...ready, eventDate: '', endDate: '' }), {}, 'dates are optional');
  assert.equal(wordsOf([{ text: 'It began.', items: [] }, { text: '', items: ['One', 'Two'] }]), 'It began.\nOne\nTwo');
  assert.ok(saveErrors({ ...ready, endDate: '1939-08-31' }).endDate, 'an end before the start');
  assert.ok(saveErrors({ ...ready, eventDate: '' }).eventDate, 'an end without a start');
  assert.equal(saveErrors({ ...ready, sourceUrl: 'javascript:alert(1)' }).sourceUrl, 'Enter a full link starting with https://');
});

test('Hindi: told from English by its letters; an emptied translation is not offered to readers', () => {
  const p = (text: string) => ({ ...emptyBlock('paragraph'), text });
  assert.equal(isHindi([p('भारत का विभाजन 1947 (Partition)')]), true);
  assert.equal(isHindi([p('The partition (विभाजन) of India')]), false);
  assert.equal(isHindi([]), false);
  assert.equal(previewOf({ ...emptyDraft(), contentHi: [p('आज़ादी')] }, null).contentHi?.length, 1);
  assert.equal(previewOf({ ...emptyDraft(), contentHi: [p(' ')] }, null).contentHi?.length, 0);
});

test('a saved article round-trips into the editor and its preview', () => {
  const saved: KnowledgeArticle = {
    id: '1',
    title: 'Indian Independence',
    slug: 'indian-independence',
    shortDescription: 'Freedom on 15 August 1947.',
    content: [{ ...emptyBlock('table'), rows: [['Year', 'Event'], ['1947', 'Independence']] }],
    contentHi: [{ ...emptyBlock('paragraph'), text: 'आज़ादी' }],
    category: { id: 'c'.repeat(24), name: 'History', slug: 'history', isEnabled: true },
    subCategory: 'India',
    coverImage: '/api/content/images/' + 'a'.repeat(32) + '.webp',
    imageAlt: 'Flag',
    imageCredit: { provider: 'Wikimedia Commons', author: 'A', license: 'CC0', licenseUrl: '', sourceUrl: '' },
    images: [
      { url: '/api/content/images/' + 'a'.repeat(32) + '.webp', alt: 'Flag', credit: { provider: 'Wikimedia Commons', author: 'A', license: 'CC0', licenseUrl: '', sourceUrl: '' } },
      { url: '/api/content/images/' + 'b'.repeat(32) + '.webp', alt: '', credit: null },
    ],
    eventDate: '1947-08-15T00:00:00.000Z',
    endDate: null,
    eventDateLabel: '',
    location: 'India',
    place: { latitude: 22.7, longitude: 79.4, region: '', country: 'India', bounds: [68, 8, 97, 35] },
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

  assert.deepEqual(d.place, saved.place, 'coordinates are kept');
  assert.equal(draftFrom({ ...saved, place: null }).place, null, 'articles from before the place search');
  assert.ok(saveErrors({ ...d, endDate: '31/02/1948' }).endDate, 'an unfinished or impossible date is reported, not dropped');

  const p = previewOf({ ...d, timeline: [...d.timeline, { date: '', title: '', description: '' }] }, { name: 'History', slug: 'history' });
  assert.equal(p.timeline.length, 1, 'empty timeline rows are left out of the preview');
  assert.equal(p.eventDate, '1947-08-15T00:00:00.000Z');
  assert.deepEqual(d.images, saved.images);
  assert.deepEqual([p.coverImage, p.imageAlt, p.imageCredit?.author], [saved.images[0].url, 'Flag', 'A'], 'the first picture is the cover');
  assert.equal(previewOf({ ...d, images: [] }, null).coverImage, '');
});

test('server field errors map by path', () => {
  assert.deepEqual(serverErrors([{ path: 'title', message: 'Enter a title' }, { path: 'title', message: 'second' }, { bad: 1 }]), { title: 'Enter a title' });
  assert.deepEqual(serverErrors(undefined), {});
  assert.deepEqual(serverErrors([{ path: 'content.2.text', message: 'Too long' }, { path: 'timeline.0.title', message: 'Too long' }]), { content: 'Too long', timeline: 'Too long' });
});
