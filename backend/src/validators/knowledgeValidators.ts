import { z } from 'zod';
import { KNOWLEDGE_BLOCK_TYPES } from '../models/KnowledgeArticle';

/**
 * Admin → Knowledge Hub and its public pages. Everything an administrator sends is checked and cleaned
 * here, on the server, whatever the browser did: text loses control characters and HTML tags (articles
 * are never rendered as HTML, but nothing tag-shaped is stored either), links must be http(s), and
 * pictures must be an http(s) address or one of our own uploads.
 */

const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Not found');

/** Control characters (except tab and newline) and anything that looks like an HTML tag, removed. */
export function cleanText(value: string): string {
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/<\/?[a-z!][^>]*>/gi, '')
      .replace(/\r\n?/g, '\n')
  );
}

const text = (max: number) =>
  z
    .string()
    .max(max * 2, `At most ${max} characters`)
    .transform((s) => cleanText(s).trim())
    .pipe(z.string().max(max, `At most ${max} characters`))
    .default('');

/** A link anyone may follow: http(s) only — never javascript:, data: or another scheme. */
const httpUrl = z
  .string()
  .trim()
  .max(2000, 'That link is too long')
  .refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Enter a full link starting with https://')
  .default('');

/** A picture: one of our uploads (/api/content/images/<id>.webp) or an http(s) address. */
export const imageUrl = z
  .string()
  .trim()
  .max(2000, 'That image address is too long')
  .refine((s) => {
    if (!s) return true;
    if (/^\/api\/content\/images\/[a-f0-9]{32}\.webp$/.test(s)) return true;
    try {
      const u = new URL(s);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Use an uploaded image or a full https:// address')
  .default('');

const list = (max: number, itemMax: number, label: string) =>
  z
    .array(z.string().max(itemMax * 2))
    .max(max, `At most ${max} ${label}`)
    .transform((items) => [...new Set(items.map((s) => cleanText(s).trim().slice(0, itemMax)).filter(Boolean))])
    .default([]);

const block = z
  .object({
    type: z.enum(KNOWLEDGE_BLOCK_TYPES),
    text: text(10000),
    level: z.union([z.literal(2), z.literal(3)]).default(2),
    ordered: z.boolean().default(false),
    items: z
      .array(z.string().max(2000))
      .max(100, 'At most 100 list items')
      .transform((items) => items.map((s) => cleanText(s).trim().slice(0, 1000)).filter(Boolean))
      .default([]),
    cite: text(300),
    url: imageUrl,
    alt: text(300),
    caption: text(500),
    rows: z
      .array(z.array(z.string().max(1000)).max(8, 'At most 8 columns'))
      .max(50, 'At most 50 table rows')
      .transform((rows) => rows.map((r) => r.map((c) => cleanText(c).trim().slice(0, 500))))
      .default([]),
  })
  .strict()
  // Only the fields a block's type uses are kept, so a paragraph never carries a stray table.
  .transform((b) => ({
    type: b.type,
    text: b.type === 'heading' || b.type === 'paragraph' || b.type === 'quote' ? b.text : '',
    level: b.type === 'heading' ? b.level : 2,
    ordered: b.type === 'list' ? b.ordered : false,
    items: b.type === 'list' ? b.items : [],
    cite: b.type === 'quote' || b.type === 'image' ? b.cite : '',
    url: b.type === 'image' ? b.url : '',
    alt: b.type === 'image' ? b.alt : '',
    caption: b.type === 'image' ? b.caption : '',
    // Empty rows are dropped — except the header (first row), which keeps its place above the data.
    rows: b.type === 'table' && b.rows.some((r) => r.some(Boolean)) ? b.rows.filter((r, i) => i === 0 || r.some(Boolean)) : [],
  }));
export type KnowledgeBlockInput = z.output<typeof block>;

const timelineEntry = z
  .object({ date: text(60), title: text(200), description: text(1000) })
  .strict();

const credit = z
  .object({ provider: text(60), author: text(300), license: text(120), licenseUrl: httpUrl, sourceUrl: httpUrl })
  .strict()
  .nullable()
  .default(null);

/** "2026-12-25" or a full ISO time; empty clears it. */
const eventDate = z
  .union([z.string().trim().max(40), z.null()])
  .default(null)
  .transform((s, ctx) => {
    if (!s) return null;
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid date' });
      return z.NEVER;
    }
    return d;
  });

const articleFields = {
  title: z.string({ message: 'Enter a title' }).transform((s) => cleanText(s).trim()).pipe(z.string().min(1, 'Enter a title').max(200, 'At most 200 characters')),
  shortDescription: text(500),
  content: z.array(block).max(200, 'At most 200 content blocks').default([]),
  category: z.string({ message: 'Choose a category' }).regex(/^[a-f0-9]{24}$/, 'Choose a category'),
  subCategory: text(80),
  coverImage: imageUrl,
  imageAlt: text(300),
  imageCredit: credit,
  eventDate,
  eventDateLabel: text(120),
  location: text(200),
  people: list(50, 120, 'people'),
  tags: list(30, 40, 'tags').transform((tags) => [...new Set(tags.map((t) => t.toLowerCase()))]),
  importantFacts: list(50, 500, 'facts'),
  timeline: z
    .array(timelineEntry)
    .max(100, 'At most 100 timeline entries')
    .transform((rows) => rows.filter((r) => r.date || r.title || r.description))
    .default([]),
  source: text(300),
  sourceUrl: httpUrl,
  isEnabled: z.boolean().default(true),
  featured: z.boolean().default(false),
};

/** A new article: saved as a draft, or published straight away when it qualifies. */
export const createArticleSchema = z.object({ ...articleFields, status: z.enum(['draft', 'published']).default('draft') }).strict();
export type CreateArticleInput = z.output<typeof createArticleSchema>;

/** A save sends the whole article. Its status changes only through publish / unpublish / archive / restore. */
export const updateArticleSchema = z.object(articleFields).strict();
export type UpdateArticleInput = z.output<typeof updateArticleSchema>;

export const articleIdParamSchema = z.object({ id: objectId }).strict();
export const articleEnabledSchema = z.object({ isEnabled: z.boolean() }).strict();
export const articleFeaturedSchema = z.object({ featured: z.boolean() }).strict();
/** Permanent delete asks for the word itself, on the server too — not just a button. */
export const deleteArticleSchema = z.object({ confirm: z.literal('DELETE', { message: 'Type DELETE to confirm' }) }).strict();

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .optional();

export const listArticlesQuerySchema = z
  .object({
    q: z.string().trim().max(120).default(''),
    /** The tab: all (everything but archived) | published | draft | disabled | archived. */
    view: z.enum(['all', 'published', 'draft', 'disabled', 'archived']).default('all'),
    category: objectId.optional(),
    status: z.enum(['any', 'draft', 'published', 'archived']).default('any'),
    enabled: z.enum(['any', 'enabled', 'disabled']).default('any'),
    featured: z.enum(['any', 'yes', 'no']).default('any'),
    /** Which date the from / to range applies to. */
    dateField: z.enum(['eventDate', 'updatedAt', 'publishedAt', 'createdAt']).default('updatedAt'),
    from: day,
    to: day,
    /** The admin's timezone offset in minutes (Date#getTimezoneOffset), so date filters use their days. */
    tz: z.coerce.number().int().min(-840).max(840).default(0),
    sort: z.enum(['recent', 'oldest', 'title', 'eventDate', 'eventDateDesc', 'published']).default('recent'),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export type ListArticlesQuery = z.infer<typeof listArticlesQuerySchema>;

// ------------------------------------------------------------------------------------ categories

export const categoryIdParamSchema = z.object({ id: objectId }).strict();

const categoryFields = {
  name: z.string({ message: 'Enter a name' }).transform((s) => cleanText(s).trim()).pipe(z.string().min(1, 'Enter a name').max(60, 'At most 60 characters')),
  description: text(300),
  order: z.number().int().min(0).max(10_000).optional(),
  isEnabled: z.boolean().default(true),
};
export const createCategorySchema = z.object(categoryFields).strict();
export type CreateCategoryInput = z.output<typeof createCategorySchema>;
export const updateCategorySchema = z
  .object({
    name: categoryFields.name.optional(),
    description: z.string().max(600).transform((s) => cleanText(s).trim().slice(0, 300)).optional(),
    order: categoryFields.order,
    isEnabled: z.boolean().optional(),
  })
  .strict();
export type UpdateCategoryInput = z.output<typeof updateCategorySchema>;

// ------------------------------------------------------------------------------------ images

export const imageSuggestionsQuerySchema = z
  .object({
    q: z.string().trim().min(2, 'Type at least two characters').max(120),
    limit: z.coerce.number().int().min(1).max(24).default(12),
  })
  .strict();

/** A suggested picture to keep: fetched by the server from the provider's own image host only. */
export const importImageSchema = z
  .object({
    url: z.string().trim().url('Not a valid image address').max(2000),
    provider: z.string().trim().max(60).default(''),
  })
  .strict();

// ------------------------------------------------------------------------------------ public

export const publicArticlesQuerySchema = z
  .object({
    q: z.string().trim().max(120).default(''),
    category: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{0,62}$/)
      .optional()
      .catch(undefined),
    sort: z.enum(['latest', 'oldest-event', 'newest-event', 'title']).catch('latest').default('latest'),
    page: z.coerce.number().int().min(1).max(1000).catch(1).default(1),
    limit: z.coerce.number().int().min(1).max(48).catch(12).default(12),
  })
  // Unknown query keys are ignored on public pages (a shared link may carry tracking parameters).
  .strip();
export type PublicArticlesQuery = z.infer<typeof publicArticlesQuerySchema>;

export const publicArticleParamSchema = z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,120}$/, 'Not found') }).strict();
