import { api } from './client';
import { newBlockKey } from '@/lib/knowledge/blockKey';

/**
 * Knowledge Hub (backend knowledgeController): Admin → Knowledge Hub manages articles and categories;
 * visitors read published, enabled articles at /history.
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
  /** Editor only: a stable identity for the block while it is edited. Never sent to the server. */
  key?: string;
}

export interface KnowledgeTimelineEntry {
  date: string;
  title: string;
  description: string;
}

export interface KnowledgeImageCredit {
  provider: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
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
  /** Archived articles in it (a category can be deleted only when it holds none at all). */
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
  eventDate: string | null;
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
  imageCredit: KnowledgeImageCredit | null;
  location: string;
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
  category: string;
  subCategory: string;
  coverImage: string;
  imageAlt: string;
  imageCredit: KnowledgeImageCredit | null;
  /** YYYY-MM-DD or empty. */
  eventDate: string;
  eventDateLabel: string;
  location: string;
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
const withoutKey = (b: KnowledgeBlock): KnowledgeBlock => {
  const copy = { ...b };
  delete copy.key;
  return copy;
};
// The editor's block keys stay in the browser: the server's block schema is strict.
const body = (d: KnowledgeArticleDraft) => ({ ...d, content: d.content.map(withoutKey), eventDate: d.eventDate || null });

export const knowledgeApi = {
  stats: (signal?: AbortSignal) => api.get<KnowledgeStats>('/api/admin/knowledge/stats', undefined, signal),
  list: (query: KnowledgeListQuery, signal?: AbortSignal) => api.get<KnowledgeArticleRow[]>('/api/admin/knowledge/articles', listQuery(query), signal),
  get: (id: string, signal?: AbortSignal) => api.get<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}`, undefined, signal),
  create: (draft: KnowledgeArticleDraft, status: 'draft' | 'published') => api.post<KnowledgeArticle>('/api/admin/knowledge/articles', { ...body(draft), status }),
  update: (id: string, draft: KnowledgeArticleDraft) => api.patch<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}`, body(draft)),
  publish: (id: string) => api.post<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/publish`),
  unpublish: (id: string) => api.post<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/unpublish`),
  archive: (id: string) => api.post<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/archive`),
  restore: (id: string) => api.post<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/restore`),
  setEnabled: (id: string, isEnabled: boolean) => api.patch<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/enabled`, { isEnabled }),
  setFeatured: (id: string, featured: boolean) => api.patch<KnowledgeArticle>(`/api/admin/knowledge/articles/${id}/featured`, { featured }),
  /** Only an archived article; the server checks the typed word too. */
  deleteForever: (id: string) => api.delete<{ id: string }>(`/api/admin/knowledge/articles/${id}`, { confirm: 'DELETE' }),

  categories: (signal?: AbortSignal) => api.get<KnowledgeCategory[]>('/api/admin/knowledge/categories', undefined, signal),
  createCategory: (input: { name: string; description: string; isEnabled: boolean }) => api.post<KnowledgeCategory>('/api/admin/knowledge/categories', input),
  createSuggestedCategories: () => api.post<{ created: string[] }>('/api/admin/knowledge/categories/suggested'),
  updateCategory: (id: string, input: Partial<{ name: string; description: string; order: number; isEnabled: boolean }>) => api.patch<KnowledgeCategory>(`/api/admin/knowledge/categories/${id}`, input),
  deleteCategory: (id: string) => api.delete<{ id: string }>(`/api/admin/knowledge/categories/${id}`),

  imageSuggestions: (q: string, signal?: AbortSignal) => api.get<{ provider: string; results: ImageSuggestion[] }>('/api/admin/knowledge/image-suggestions', { q, limit: 12 }, signal),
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
  eventDateLabel: string;
  location: string;
  featured: boolean;
  readingMinutes: number;
  publishedAt: string | null;
}

export interface PublicKnowledgeHub {
  categories: Array<{ name: string; slug: string; description: string; count: number }>;
  activeCategory: { name: string; slug: string; description: string } | null;
  featured: PublicKnowledgeCard[];
  articles: PublicKnowledgeCard[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface PublicKnowledgeArticle {
  article: PublicKnowledgeCard & {
    content: KnowledgeBlock[];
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
  key: newBlockKey(),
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
