import type { KnowledgeArticle, KnowledgeArticleDraft, KnowledgeBlock, PublicKnowledgeArticle } from '@/lib/api/knowledge';
import { isDay } from './calendar';

/**
 * The Knowledge Hub editor's rules, without React: an empty draft, a draft from a saved article,
 * what blocks publishing (the server checks the same — see knowledgeController.publishProblems), and
 * the server's field errors as a map. Unit-tested.
 */
export type FieldErrors = Record<string, string>;

const NOT_A_DATE = 'Enter a real date as DD/MM/YYYY, for example 06/08/1945';

export const emptyDraft = (category = ''): KnowledgeArticleDraft => ({
  title: '',
  shortDescription: '',
  content: [],
  contentHi: [],
  category,
  subCategory: '',
  images: [],
  eventDate: '',
  endDate: '',
  eventDateLabel: '',
  location: '',
  place: null,
  people: [],
  tags: [],
  importantFacts: [],
  timeline: [],
  source: '',
  sourceUrl: '',
  isEnabled: true,
  featured: false,
});

const copyOf = (blocks: KnowledgeBlock[]): KnowledgeBlock[] => blocks.map((b) => ({ ...b, items: [...b.items], rows: b.rows.map((r) => [...r]) }));

export function draftFrom(a: KnowledgeArticle): KnowledgeArticleDraft {
  return {
    title: a.title,
    shortDescription: a.shortDescription,
    content: copyOf(a.content),
    contentHi: copyOf(a.contentHi ?? []),
    category: a.category?.id ?? '',
    subCategory: a.subCategory,
    images: a.images.map((p) => ({ ...p, credit: p.credit ? { ...p.credit } : null })),
    eventDate: a.eventDate ? a.eventDate.slice(0, 10) : '',
    endDate: a.endDate ? a.endDate.slice(0, 10) : '',
    eventDateLabel: a.eventDateLabel,
    location: a.location,
    place: a.place ? { ...a.place, bounds: [...a.place.bounds] } : null,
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

/** Whether a description is already written in Hindi (most of its letters are Devanagari). */
export function isHindi(content: Array<Pick<KnowledgeBlock, 'text' | 'items'>>): boolean {
  const words = wordsOf(content);
  return (words.match(/\p{Script=Devanagari}/gu)?.length ?? 0) > (words.match(/\p{Script=Latin}/gu)?.length ?? 0);
}

export const blockHasContent = (b: KnowledgeBlock) => Boolean(b.text.trim() || b.items.some((i) => i.trim()) || b.url || b.rows.some((r) => r.some((c) => c.trim())));

/** What every save needs. */
export function saveErrors(d: KnowledgeArticleDraft): FieldErrors {
  const e: FieldErrors = {};
  if (!d.title.trim()) e.title = 'Enter a title';
  if (!d.category) e.category = 'Choose a category';
  if (d.sourceUrl && !/^https?:\/\/\S+$/i.test(d.sourceUrl.trim())) e.sourceUrl = 'Enter a full link starting with https://';
  return { ...e, ...dateErrors(d) };
}

/** What is wrong with the dates as they stand (an unfinished one is kept as typed, and reported here). */
export function dateErrors(d: Pick<KnowledgeArticleDraft, 'eventDate' | 'endDate'>): FieldErrors {
  const e: FieldErrors = {};
  if (d.eventDate && !isDay(d.eventDate)) e.eventDate = NOT_A_DATE;
  if (d.endDate && !isDay(d.endDate)) e.endDate = NOT_A_DATE;
  else if (d.endDate && !d.eventDate) e.eventDate = 'Choose the start date too';
  else if (d.endDate && !e.eventDate && d.endDate < d.eventDate) e.endDate = 'The end date can’t be before the start date';
  return e;
}

/** The description's words alone, for looking up its dates. */
export const wordsOf = (content: Array<Pick<KnowledgeBlock, 'text' | 'items'>>): string => content.flatMap((b) => [b.text, ...b.items]).filter((t) => t.trim()).join('\n').slice(0, 20_000);

/** What publishing needs on top (mirrors the server). Dates are optional. */
export function publishErrors(d: KnowledgeArticleDraft): FieldErrors {
  const e = saveErrors(d);
  if (!d.content.some(blockHasContent)) e.content = 'Write the description';
  return e;
}

/** The server's details ([{ path, message }]) as field errors (first message per field). */
export function serverErrors(details: unknown): FieldErrors {
  const e: FieldErrors = {};
  if (Array.isArray(details)) {
    for (const d of details as Array<{ path?: unknown; message?: unknown }>) {
      if (typeof d?.path !== 'string' || typeof d?.message !== 'string') continue;
      // Nested paths (content.3.text, timeline.0.title) belong to their section.
      const top = d.path.split('.')[0];
      if (!e[top]) e[top] = d.message;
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
    excerpt: d.shortDescription,
    coverImage: d.images[0]?.url ?? '',
    imageAlt: d.images[0]?.alt || d.title,
    category,
    subCategory: d.subCategory,
    eventDate: isDay(d.eventDate) ? `${d.eventDate}T00:00:00.000Z` : null,
    endDate: isDay(d.endDate) ? `${d.endDate}T00:00:00.000Z` : null,
    eventDateLabel: d.eventDateLabel,
    location: d.location,
    featured: d.featured,
    readingMinutes: Math.max(1, Math.round(words / 200)),
    publishedAt: null,
    content: d.content,
    contentHi: d.contentHi.filter(blockHasContent),
    people: d.people,
    tags: d.tags,
    importantFacts: d.importantFacts.filter((f) => f.trim()),
    timeline: d.timeline.filter((t) => t.date || t.title || t.description),
    imageCredit: d.images[0]?.credit ?? null,
    source: d.source,
    sourceUrl: d.sourceUrl,
    updatedAt: new Date().toISOString(),
  };
}
