import { z } from 'zod';
import { KNOWLEDGE_BLOCK_TYPES, MAX_ARTICLE_IMAGES } from '../models/KnowledgeArticle';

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
      .array(z.string().max(2000, 'A list item can have at most 2000 characters'))
      .max(200, 'At most 200 list items')
      .transform((items) => items.map((s) => cleanText(s).trim()).filter(Boolean))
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

/** The article's pictures, cover first; the same picture is kept once (by address, or by the page it came from). */
const images = z
  .array(z.object({ url: imageUrl.pipe(z.string().min(1, 'Choose an image')), alt: text(300), credit }).strict())
  .max(MAX_ARTICLE_IMAGES, `At most ${MAX_ARTICLE_IMAGES} images`)
  .transform((list) => list.filter((p, i) => i === list.findIndex((q) => q.url === p.url || Boolean(p.credit?.sourceUrl && p.credit.sourceUrl === q.credit?.sourceUrl))))
  .optional();

/** Coordinates and region of a location chosen from the place search. */
const place = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    region: text(120),
    country: text(120),
    bounds: z.union([z.tuple([z.number(), z.number(), z.number(), z.number()]), z.tuple([])]).default([]),
  })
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

const blocks = z.array(block).max(500, 'The description is too long (at most 500 paragraphs, headings and lists)');

const articleFields = {
  title: z.string({ message: 'Enter a title' }).transform((s) => cleanText(s).trim()).pipe(z.string().min(1, 'Enter a title').max(200, 'At most 200 characters')),
  shortDescription: text(500),
  content: blocks.default([]),
  /** The description in Hindi. Left out: what is saved stays. */
  contentHi: blocks.optional(),
  category: z.string({ message: 'Choose a category' }).regex(/^[a-f0-9]{24}$/, 'Choose a category'),
  subCategory: text(80),
  /** With `images`, the cover is its first and the three fields below are ignored; without, they set just the cover. */
  images,
  coverImage: imageUrl,
  imageAlt: text(300),
  imageCredit: credit,
  eventDate,
  endDate: eventDate,
  eventDateLabel: text(120),
  location: text(200),
  place,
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

/** An end date needs a start date, and can't come before it. */
function checkDates(a: { eventDate: Date | null; endDate: Date | null }, ctx: z.RefinementCtx) {
  if (!a.endDate) return;
  if (!a.eventDate) ctx.addIssue({ code: 'custom', path: ['eventDate'], message: 'Choose the start date too' });
  else if (a.endDate < a.eventDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'The end date can’t be before the start date' });
}

/** A new article: saved as a draft, or published straight away when it qualifies. */
export const createArticleSchema = z.object({ ...articleFields, status: z.enum(['draft', 'published']).default('draft') }).strict().superRefine(checkDates);
export type CreateArticleInput = z.output<typeof createArticleSchema>;

/**
 * A save sends the whole article, and may set its visibility (draft or published) in the same step.
 * Archiving, restoring and deleting have their own requests.
 */
export const updateArticleSchema = z.object({ ...articleFields, status: z.enum(['draft', 'published']).optional() }).strict().superRefine(checkDates);
export type UpdateArticleInput = z.output<typeof updateArticleSchema>;

export const articleIdParamSchema = z.object({ id: objectId }).strict();
export const articleEnabledSchema = z.object({ isEnabled: z.boolean() }).strict();
export const articleFeaturedSchema = z.object({ featured: z.boolean() }).strict();

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .optional();

export const listArticlesQuerySchema = z
  .object({
    q: z.string().trim().max(120).default(''),
    /**
     * The tab. Every article is in exactly one besides "all": archived, draft, published, or
     * disabled (published but switched off) — so the counts add up to "all". Articles in Trash are in none.
     */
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
    limit: z.coerce.number().int().min(1).max(24).default(4),
  })
  .strict();

export const titleSuggestionsQuerySchema = z
  .object({
    q: z.string().trim().min(2, 'Type at least two characters').max(120),
    limit: z.coerce.number().int().min(1).max(12).default(8),
  })
  .strict();

export const locationSearchQuerySchema = z
  .object({
    q: z.string().trim().min(2, 'Type at least two characters').max(100),
    limit: z.coerce.number().int().min(1).max(15).default(10),
  })
  .strict();

/** The public page's heading and introduction; an empty one goes back to the default. */
export const knowledgePageSchema = z.object({ heading: text(120), intro: text(400) }).strict();
export type KnowledgePageInput = z.output<typeof knowledgePageSchema>;

/** What a description is generated from: the title and the selected pictures. */
export const describeArticleSchema = z
  .object({
    title: text(200).pipe(z.string().min(3, 'Enter a title first')),
    images: z.array(z.object({ alt: text(300), sourceUrl: httpUrl }).strict()).max(MAX_ARTICLE_IMAGES).default([]),
  })
  .strict();
export type DescribeArticleInput = z.output<typeof describeArticleSchema>;

/** The description to translate, as it is in the editor (saved or not). */
export const translateArticleSchema = z.object({ content: blocks.min(1, 'Write the description first') }).strict();
export type TranslateArticleInput = z.output<typeof translateArticleSchema>;

/** Any other description of the admin panel (plain text), and the language it should be in. */
export const translateTextSchema = z
  .object({
    text: z.string().transform((s) => cleanText(s).trim()).pipe(z.string().min(1, 'Write the description first').max(5_000, 'At most 5000 characters')),
    to: z.enum(['hi', 'en']),
  })
  .strict();
export type TranslateTextInput = z.output<typeof translateTextSchema>;

/** What dates are looked up from: the title, and the description as plain text when there is one. */
export const articleDatesSchema = z
  .object({
    title: text(200).pipe(z.string().min(3, 'Enter a title first')),
    description: text(20_000),
  })
  .strict();
export type ArticleDatesInput = z.output<typeof articleDatesSchema>;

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
