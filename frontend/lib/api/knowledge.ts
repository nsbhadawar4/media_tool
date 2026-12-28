import { api } from './client';
import { lifecycleApi } from './contentLifecycle';

/**
 * Knowledge Hub (backend knowledgeController): Admin → Knowledge Hub manages articles and categories;
 * signed-in users of 18 and over read published, enabled articles at /knowledge.
 */

export type KnowledgeStatus = 'draft' | 'published' | 'archived';
export type KnowledgeBlockType = 'heading' | 'paragraph' | 'list' | 'quote' | 'image' | 'table';

export interface KnowledgeBlock {
  type: KnowledgeBlockType;
  text: string;
  level: 2 | 3;
  ordered: boolean;
  items: string[];
  cite: string;
  url: string;
  alt: string;
  caption: string;
  rows: string[][];
}

export interface KnowledgeTimelineEntry {
  date: string;
  title: string;
  description: string;
}

/** Where a location is, when it was chosen from the place search. */
export interface KnowledgePlace {
  latitude: number;
  longitude: number;
  region: string;
  country: string;
  /** [west, south, east, north], or empty when unknown. */
  bounds: number[];
}

export interface LocationSuggestion {
  id: string;
  name: string;
  label: string;
  /** Another name it was found by ("Constantinople"). */
  alias?: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
  bounds: number[] | null;
}

/** A choice in the article form's category picker. `id` null: ready-made, created when chosen. */
export interface CategoryOption {
  id: string | null;
  name: string;
  description: string;
  isEnabled: boolean;
  /** More words it is found by. */
  keywords: string;
}

export interface KnowledgeImageCredit {
  provider: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}

/** One of an article's pictures (up to four, the cover first). */
export interface KnowledgePicture {
  url: string;
  alt: string;
  credit: KnowledgeImageCredit | null;
}

export interface TitleSuggestion {
  title: string;
  description: string;
}

export interface KnowledgeCategoryRef {
  id: string;
  name: string;
  slug: string;
  isEnabled: boolean;
}

export interface KnowledgeCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  order: number;
  isEnabled: boolean;
  /** Articles in it (not archived). */
  articles: number;
  /** Archived articles, and those in Trash (a category can be deleted only when it holds none at all). */
  archived: number;
  /** Of those, how many visitors can read (published and enabled). */
  live: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeArticleRow {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  category: KnowledgeCategoryRef | null;
  subCategory: string;
  coverImage: string;
  imageAlt: string;
  /** Start date. */
  eventDate: string | null;
  /** Only for something that went on for days or years. */
  endDate: string | null;
  eventDateLabel: string;
  status: KnowledgeStatus;
  isEnabled: boolean;
  featured: boolean;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeArticle extends KnowledgeArticleRow {
  content: KnowledgeBlock[];
  /** The description in Hindi; empty when it has not been translated. */
  contentHi: KnowledgeBlock[];
  imageCredit: KnowledgeImageCredit | null;
  /** Cover first. For an article from before several could be chosen: just its cover. */
  images: KnowledgePicture[];
  location: string;
  /** Null for typed text, and for articles from before the place search. */
  place: KnowledgePlace | null;
  people: string[];
  tags: string[];
  importantFacts: string[];
  timeline: KnowledgeTimelineEntry[];
  source: string;
  sourceUrl: string;
  readingMinutes: number;
}

/** What the editor saves. */
export interface KnowledgeArticleDraft {
  title: string;
  shortDescription: string;
  content: KnowledgeBlock[];
  contentHi: KnowledgeBlock[];
  category: string;
  subCategory: string;
  /** Up to four; the first is the cover. */
  images: KnowledgePicture[];
  /** YYYY-MM-DD or empty. */
  eventDate: string;
  /** YYYY-MM-DD or empty (optional). */
  endDate: string;
  eventDateLabel: string;
  location: string;
  place: KnowledgePlace | null;
  people: string[];
  tags: string[];
  importantFacts: string[];
  timeline: KnowledgeTimelineEntry[];
  source: string;
  sourceUrl: string;
  isEnabled: boolean;
  featured: boolean;
}

export interface KnowledgeStats {
  total: number;
  published: number;
  drafts: number;
  disabled: number;
  archived: number;
  featured: number;
  categories: number;
}

export type KnowledgeView = 'all' | 'published' | 'draft' | 'disabled' | 'archived';

export interface KnowledgeListQuery {
  q: string;
  view: KnowledgeView;
  category?: string;
  enabled: 'any' | 'enabled' | 'disabled';
  featured: 'any' | 'yes' | 'no';
  dateField: 'eventDate' | 'updatedAt' | 'publishedAt' | 'createdAt';
  from?: string;
  to?: string;
  sort: 'recent' | 'oldest' | 'title' | 'eventDate' | 'eventDateDesc' | 'published';
  page: number;
  limit: number;
}

export interface ImageSuggestion {
  id: string;
  title: string;
  thumbnailUrl: string;
  /** The preview in several sizes, for <img srcset>. */
  thumbnailSrcSet?: string;
  imageUrl: string;
  width: number;
  height: number;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  provider: string;
}

export interface StoredImage {
  url: string;
  width: number;
  height: number;
}

export interface GeneratedDescription {
  blocks: Array<Pick<KnowledgeBlock, 'text' | 'items'> & { type: 'heading' | 'paragraph' | 'list' }>;
  /** The article its facts come from; null when none covers the title and nothing was checked. */
  source: { name: string; title: string; url: string } | null;
  /** Positions of the pictures that don't seem to be about the title. */
  unrelatedImages: number[];
}

export interface TranslatedDescription {
  content: KnowledgeBlock[];
  /** Years, figures and dates that don't agree with the original. */
  differences: string[];
}

/** When a title's subject began and ended ("YYYY-MM-DD"), or in words when no exact day is known; all empty when nothing was found. */
export interface FoundDates {
  eventDate: string;
  endDate: string;
  eventDateLabel: string;
  source: { name: string; title: string; url: string } | null;
}

export interface KnowledgePageText {
  heading: string;
  intro: string;
}

/** Everything the Knowledge Hub admin shows — invalidated after any change. */
export const KNOWLEDGE_KEY = ['admin', 'knowledge'] as const;

// A date range is sent with the browser's timezone offset, so "25 Dec" means the admin's 25 December.
const listQuery = (q: KnowledgeListQuery) => ({
  ...q,
  q: q.q || undefined,
  category: q.category || undefined,
  from: q.from || undefined,
  to: q.to || undefined,
  tz: q.from || q.to ? new Date(`${q.from || q.to}T12:00:00`).getTimezoneOffset() : undefined,
});
const body = (d: KnowledgeArticleDraft) => ({ ...d, eventDate: d.eventDate || null, endDate: d.endDate || null });

/** What Trash calls a Knowledge Hub article. */
const ref = (id: string) => ({ kind: 'knowledge' as const, id });

export const knowledgeApi = {
  stats: (signal?: AbortSignal) => api.get<KnowledgeStats>('/api/admin/knowledge/stats', undefined, signal),
  list: (query: KnowledgeListQuery, signal?: AbortSignal) => api.get<KnowledgeArticleRow[]>('/api/admin/knowledge/articles', listQuery(query), signal),
  get: (id: string, signal?: AbortSignal) => api.get<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}`, undefined, signal),
  create: (draft: KnowledgeArticleDraft, status: 'draft' | 'published') => api.post<KnowledgeArticle>('/api/admin/knowledge/articles', { ...body(draft), status }),
  /** `status` publishes it, or takes it back to draft, in the same save. */
  update: (id: string, draft: KnowledgeArticleDraft, status?: 'draft' | 'published') => api.patch<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}`, { ...body(draft), status }),
  publish: (id: string) => api.post<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/publish`),
  unpublish: (id: string) => api.post<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/unpublish`),
  archive: (id: string) => api.post<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/archive`),
  restore: (id: string) => api.post<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/restore`),
  setEnabled: (id: string, isEnabled: boolean) => api.patch<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/enabled`, { isEnabled }),
  setFeatured: (id: string, featured: boolean) => api.patch<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/featured`, { featured }),
  /** Delete: to the admin panel's Trash, where it can be restored or deleted for good. */
  trash: async (id: string, archived: boolean) => {
    if (!archived) return void (await lifecycleApi.trash(ref(id)));
    const { results } = (await lifecycleApi.moveToTrash([ref(id)])).data;
    if (!results[0]?.ok) throw new Error(results[0]?.message ?? 'The article could not be moved to Trash');
  },

  categories: (signal?: AbortSignal) => api.get<KnowledgeCategory[]>('/api/admin/knowledge/categories', undefined, signal),
  categoryOptions: (signal?: AbortSignal) => api.get<CategoryOption[]>('/api/admin/knowledge/categories/options', undefined, signal),
  createCategory: (input: { name: string; description: string; isEnabled: boolean }) => api.post<KnowledgeCategory>('/api/admin/knowledge/categories', input),
  createSuggestedCategories: () => api.post<{ created: string[] }>('/api/admin/knowledge/categories/suggested'),
  updateCategory: (id: string, input: Partial<{ name: string; description: string; order: number; isEnabled: boolean }>) => api.patch<KnowledgeCategory>(`/api/admin/knowledge/categories/${id}`, input),
  deleteCategory: (id: string) => api.delete<{ id: string }>(`/api/admin/knowledge/categories/${id}`),

  locations: (q: string, signal?: AbortSignal) => api.get<{ provider: string; results: LocationSuggestion[] }>('/api/admin/knowledge/locations', { q }, signal),
  imageSuggestions: (q: string, signal?: AbortSignal) => api.get<{ provider: string; results: ImageSuggestion[] }>('/api/admin/knowledge/image-suggestions', { q, limit: 12 }, signal),
  titleSuggestions: (q: string, signal?: AbortSignal) => api.get<{ provider: string; results: TitleSuggestion[] }>('/api/admin/knowledge/title-suggestions', { q }, signal),
  /** Written by AI from the title's own source; nothing is saved. */
  generateDescription: (title: string, images: KnowledgePicture[]) =>
    api.post<GeneratedDescription>('/api/admin/knowledge/description', { title, images: images.map((p) => ({ alt: p.alt, sourceUrl: p.credit?.sourceUrl ?? '' })) }),
  /** The description in Hindi, by AI; nothing is saved. */
  translateDescription: (content: KnowledgeBlock[]) => api.post<TranslatedDescription>('/api/admin/knowledge/translation', { content }),
  /** Any other description of the admin panel, in Hindi or English; nothing is saved. */
  translateText: (text: string, to: 'hi' | 'en') => api.post<{ text: string; differences: string[] }>('/api/admin/translation', { text, to }),
  /** Visitors: a published article's description in Hindi, translated and kept by the server the first time. */
  readInHindi: (slug: string) => api.post<{ content: KnowledgeBlock[] }>(`/api/content/knowledge/articles/${encodeURIComponent(slug)}/hindi`),
  /** Read from the title's own source and the description; nothing is saved. */
  findDates: (title: string, description: string) => api.post<FoundDates>('/api/admin/knowledge/dates', { title, description }),
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append('image', file);
    return api.postForm<StoredImage>('/api/admin/knowledge/images', form);
  },
  importImage: (url: string, provider: string) => api.post<StoredImage>('/api/admin/knowledge/images/import', { url, provider }),
};

// ------------------------------------------------------------------------------------ public

export interface PublicKnowledgeCard {
  slug: string;
  title: string;
  shortDescription: string;
  coverImage: string;
  imageAlt: string;
  category: { name: string; slug: string } | null;
  subCategory: string;
  eventDate: string | null;
  endDate: string | null;
  eventDateLabel: string;
  location: string;
  featured: boolean;
  readingMinutes: number;
  publishedAt: string | null;
}

export interface PublicKnowledgeHub {
  /** The page's heading and introduction, set in the admin panel. Absent from a compiled backend older than this. */
  page?: KnowledgePageText;
  categories: Array<{ name: string; slug: string; description: string; count: number }>;
  activeCategory: { name: string; slug: string; description: string } | null;
  featured: PublicKnowledgeCard[];
  articles: PublicKnowledgeCard[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface PublicKnowledgeArticle {
  article: PublicKnowledgeCard & {
    /** The opening of the description as plain text (search results, link previews). */
    excerpt: string;
    content: KnowledgeBlock[];
    /** In Hindi, when there is one. Absent from a compiled backend older than this. */
    contentHi?: KnowledgeBlock[];
    people: string[];
    tags: string[];
    importantFacts: string[];
    timeline: KnowledgeTimelineEntry[];
    imageCredit: KnowledgeImageCredit | null;
    source: string;
    sourceUrl: string;
    updatedAt: string;
  };
  related: PublicKnowledgeCard[];
}

export const emptyBlock = (type: KnowledgeBlockType): KnowledgeBlock => ({
  type,
  text: '',
  level: 2,
  ordered: false,
  items: type === 'list' ? [''] : [],
  cite: '',
  url: '',
  alt: '',
  caption: '',
  rows: type === 'table' ? [['', ''], ['', '']] : [],
});
