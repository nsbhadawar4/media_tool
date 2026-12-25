import type { KnowledgeArticle, KnowledgeArticleDraft, KnowledgeBlock, PublicKnowledgeArticle } from '@/lib/api/knowledge';
import { newBlockKey } from './blockKey';

/**
 * The Knowledge Hub editor's rules, without React: an empty draft, a draft from a saved article,
 * what blocks publishing (the server checks the same — see knowledgeController.publishProblems), and
 * the server's field errors as a map. Unit-tested.
 */
export type FieldErrors = Record<string, string>;

export const emptyDraft = (category = ''): KnowledgeArticleDraft => ({
  title: '',
  shortDescription: '',
  content: [{ key: newBlockKey(), type: 'paragraph', text: '', level: 2, ordered: false, items: [], cite: '', url: '', alt: '', caption: '', rows: [] }],
  category,
  subCategory: '',
  coverImage: '',
  imageAlt: '',
  imageCredit: null,
  eventDate: '',
  eventDateLabel: '',
  location: '',
  people: [],
  tags: [],
  importantFacts: [],
  timeline: [],
  source: '',
  sourceUrl: '',
  isEnabled: true,
  featured: false,
});

export function draftFrom(a: KnowledgeArticle): KnowledgeArticleDraft {
  return {
    title: a.title,
    shortDescription: a.shortDescription,
    content: a.content.map((b) => ({ ...b, key: newBlockKey(), items: [...b.items], rows: b.rows.map((r) => [...r]) })),
    category: a.category?.id ?? '',
    subCategory: a.subCategory,
    coverImage: a.coverImage,
    imageAlt: a.imageAlt,
    imageCredit: a.imageCredit ? { ...a.imageCredit } : null,
    eventDate: a.eventDate ? a.eventDate.slice(0, 10) : '',
    eventDateLabel: a.eventDateLabel,
    location: a.location,
    people: [...a.people],
    tags: [...a.tags],
    importantFacts: [...a.importantFacts],
    timeline: a.timeline.map((t) => ({ ...t })),
    source: a.source,
    sourceUrl: a.sourceUrl,
    isEnabled: a.isEnabled,
    featured: a.featured,
  };
}

const blockHasContent = (b: KnowledgeBlock) => Boolean(b.text.trim() || b.items.some((i) => i.trim()) || b.url || b.rows.some((r) => r.some((c) => c.trim())));

/** A picture address the server accepts: one of our uploads, or a full http(s) link. */
export const validImageUrl = (url: string) => !url || /^\/api\/content\/images\/[a-f0-9]{32}\.webp$/.test(url) || /^https?:\/\/\S+$/i.test(url);

/** What every save needs. */
export function saveErrors(d: KnowledgeArticleDraft): FieldErrors {
  const e: FieldErrors = {};
  if (!d.title.trim()) e.title = 'Enter a title';
  if (!d.category) e.category = 'Choose a category';
  if (d.sourceUrl && !/^https?:\/\/\S+$/i.test(d.sourceUrl.trim())) e.sourceUrl = 'Enter a full link starting with https://';
  const badImage = d.content.findIndex((b) => b.type === 'image' && !validImageUrl(b.url));
  if (badImage >= 0) e.content = `Block ${badImage + 1}: use an uploaded image or a full https:// address`;
  return e;
}

/** What publishing needs on top (mirrors the server). */
export function publishErrors(d: KnowledgeArticleDraft): FieldErrors {
  const e = saveErrors(d);
  if (!d.shortDescription.trim()) e.shortDescription = 'Add a short description — it shows on the article card';
  if (!d.content.some(blockHasContent)) e.content = 'Write the article — add at least one paragraph';
  return e;
}

/** The server's details ([{ path, message }]) as field errors (first message per field). */
export function serverErrors(details: unknown): FieldErrors {
  const e: FieldErrors = {};
  if (Array.isArray(details)) {
    for (const d of details as Array<{ path?: unknown; message?: unknown }>) {
      if (typeof d?.path !== 'string' || typeof d?.message !== 'string') continue;
      // Nested paths (content.3.text, timeline.0.title) belong to their section; a block names its number.
      const [top, index] = d.path.split('.');
      const n = Number(index);
      const message = top === 'content' && index !== undefined && Number.isInteger(n) ? `Block ${n + 1}: ${d.message}` : d.message;
      if (!e[top]) e[top] = message;
    }
  }
  return e;
}

/** A draft as the public page would show it — for the editor's live preview. */
export function previewOf(d: KnowledgeArticleDraft, category: { name: string; slug: string } | null): PublicKnowledgeArticle['article'] {
  const words = [d.shortDescription, ...d.content.flatMap((b) => [b.text, ...b.items, ...b.rows.flat()]), ...d.importantFacts, ...d.timeline.flatMap((t) => [t.title, t.description])]
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return {
    slug: 'preview',
    title: d.title || 'Untitled article',
    shortDescription: d.shortDescription,
    coverImage: d.coverImage,
    imageAlt: d.imageAlt || d.title,
    category,
    subCategory: d.subCategory,
    eventDate: d.eventDate ? `${d.eventDate}T00:00:00.000Z` : null,
    eventDateLabel: d.eventDateLabel,
    location: d.location,
    featured: d.featured,
    readingMinutes: Math.max(1, Math.round(words / 200)),
    publishedAt: null,
    content: d.content,
    people: d.people,
    tags: d.tags,
    importantFacts: d.importantFacts.filter((f) => f.trim()),
    timeline: d.timeline.filter((t) => t.date || t.title || t.description),
    imageCredit: d.coverImage ? d.imageCredit : null,
    source: d.source,
    sourceUrl: d.sourceUrl,
    updatedAt: new Date().toISOString(),
  };
}

/** Wraps the selected text of a field in markers (or inserts them around a placeholder). */
export function wrapSelection(value: string, start: number, end: number, before: string, after: string, placeholder: string): { value: string; start: number; end: number } {
  const selected = value.slice(start, end) || placeholder;
  const next = value.slice(0, start) + before + selected + after + value.slice(end);
  return { value: next, start: start + before.length, end: start + before.length + selected.length };
}
