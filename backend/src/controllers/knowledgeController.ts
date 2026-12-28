import type { Request, Response } from 'express';
import { Types, type HydratedDocument, type PipelineStage, type QueryFilter, type SortOrder } from 'mongoose';

import { KnowledgeArticle, picturesOf, type IKnowledgeArticle, type IKnowledgeBlock, type IKnowledgeImageCredit, type IKnowledgePicture, type KnowledgeStatus } from '../models/KnowledgeArticle';
import { KnowledgeCategory, type IKnowledgeCategory } from '../models/KnowledgeCategory';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { logger } from '../utils/logger';
import { sendSuccess } from '../utils/apiResponse';
import { logActivity } from '../services/activityService';
import type { ActivityAction } from '../config/constants';
import { slugify } from '../validators/classValidators';
import { describeArticle, DescribeError } from '../services/knowledge/describe';
import { translateText, translateToHindi, type TranslatedDescription } from '../services/knowledge/translate';
import { findDates } from '../services/knowledge/eventDates';
import { downloadSuggestedImage, getImageSearchProvider, ImageImportError, suggestImages } from '../services/knowledge/imageSearch';
import { locationProviderName, suggestLocations } from '../services/knowledge/locationSearch';
import { suggestTitles, titleProviderName } from '../services/knowledge/titleSearch';
import { getKnowledgePage } from '../services/settingsService';
import { SiteSetting } from '../models/SiteSetting';
import { NOT_TRASHED_FILTER } from '../services/archive';
import { storeContentImage } from './adminClassController';
import type {
  DescribeArticleInput,
  KnowledgePageInput,
  ArticleDatesInput,
  TranslateArticleInput,
  TranslateTextInput,
  CreateArticleInput,
  CreateCategoryInput,
  KnowledgeBlockInput,
  ListArticlesQuery,
  PublicArticlesQuery,
  UpdateArticleInput,
  UpdateCategoryInput,
} from '../validators/knowledgeValidators';

/**
 * Admin → Knowledge Hub: articles (past events, people, discoveries, music and culture…) and their
 * categories, and the public reads behind /knowledge. Everything is in the database; nothing here holds
 * an article of its own.
 *
 * Deleting an article moves it to the admin panel's Trash (adminLifecycleController, kind "knowledge"),
 * which restores it or deletes it for good; nothing here shows or changes an article in Trash.
 *
 * Visitors see an article only when it is published, enabled and its category is enabled — checked in
 * one place (publicFilter), for lists, the featured row, related articles and a direct address alike.
 * Who created or changed an article is always the signed-in administrator, never a value from a body.
 */

const userId = (req: Request) => new Types.ObjectId(req.user!.id);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The most articles that can be featured at once — the public featured row stays a highlight. */
export const MAX_FEATURED = 12;

/**
 * Ready-made categories. The article form offers those that don't exist yet next to the real ones, and
 * makes one real when it is chosen; "Add suggested categories" creates them all. `keywords` are further
 * words they are found by ("science" finds Inventions & Discoveries).
 */
export const SUGGESTED_CATEGORIES: ReadonlyArray<{ name: string; description: string; keywords?: string }> = [
  { name: 'Wars & Battles', description: 'Wars, battles and the events around them.', keywords: 'military conflict army fight' },
  { name: 'Indian History', description: 'The people and events that shaped India.', keywords: 'bharat mughal maratha rajput' },
  { name: 'World History', description: 'Events that shaped the world.', keywords: 'international global' },
  { name: 'Scientists', description: 'The people behind great discoveries.', keywords: 'physicist chemist' },
  { name: 'Inventions & Discoveries', description: 'Who invented or discovered what, and when.', keywords: 'science scientific inventor' },
  { name: 'Important People', description: 'Leaders, thinkers and pioneers.', keywords: 'leaders biography personalities famous' },
  { name: 'Independence & Freedom', description: 'How nations won their freedom.', keywords: 'liberation' },
  { name: 'Ancient History', description: 'The earliest civilisations and empires.', keywords: 'civilisation civilization' },
  { name: 'Medieval History', description: 'Kingdoms and events of the Middle Ages.', keywords: 'middle ages kingdoms' },
  { name: 'Modern History', description: 'From the age of revolutions to today.', keywords: 'revolution' },
  { name: 'Science', description: 'How science moved forward.', keywords: 'physics chemistry biology' },
  { name: 'Technology', description: 'Machines, computers and the ideas behind them.', keywords: 'computers engineering' },
  { name: 'Music & Culture', description: 'Songs, composers, festivals and traditions.', keywords: 'art songs dance festivals' },
  { name: 'Geography', description: 'Places, countries and explorations.', keywords: 'places maps explorers' },
  { name: 'Historical Events', description: 'Days that changed history.' },
  { name: 'World Wars', description: 'The First and Second World Wars.', keywords: 'ww1 ww2 wwi wwii' },
  { name: 'Indian Wars', description: 'Wars and battles fought in or by India.', keywords: 'battles' },
  { name: 'War History', description: 'How wars began, were fought and ended.', keywords: 'battles military' },
  { name: 'Scientific Discoveries', description: 'Breakthroughs and how they were made.' },
];

/** Kept large either way up: a portrait held to a landscape box would lose most of its detail. */
const ARTICLE_IMAGE = { width: 2400, height: 2400, fit: 'inside' } as const;

// ------------------------------------------------------------------------------------ helpers

async function uniqueSlug(model: 'article' | 'category', title: string): Promise<string> {
  const base = slugify(title).slice(0, model === 'article' ? 100 : 50) || (model === 'article' ? 'article' : 'category');
  const exists = (slug: string) => (model === 'article' ? KnowledgeArticle.exists({ slug }) : KnowledgeCategory.exists({ slug }));
  for (let n = 1; n < 1000; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await exists(slug))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function findArticle(id: string) {
  const article = await KnowledgeArticle.findById(id);
  if (!article) throw AppError.notFound('Article not found');
  if (article.trashedAt) throw AppError.notFound('This article is in Trash. Restore it from Trash / Deleted first.');
  return article;
}

async function findCategory(id: string) {
  const category = await KnowledgeCategory.findById(id);
  if (!category) throw AppError.notFound('Category not found');
  return category;
}

/** The category an article is filed under, checked to exist (never trusted from the browser). */
async function assertCategory(id: string) {
  const category = await KnowledgeCategory.findById(id);
  if (!category) throw AppError.badRequest('Choose a category', [{ path: 'category', message: 'That category no longer exists' }]);
  return category;
}

const blockHasContent = (b: Pick<KnowledgeBlockInput, 'text' | 'items' | 'url' | 'rows'>) => Boolean(b.text.trim() || b.items.length || b.url || b.rows.length);

interface Problem {
  path: string;
  message: string;
}

/** What stops an article from being published: it needs a title and a description. Dates are optional. */
export function publishProblems(a: {
  title: string;
  content: Array<Pick<KnowledgeBlockInput, 'text' | 'items' | 'url' | 'rows'>>;
}): Problem[] {
  const problems: Problem[] = [];
  if (!a.title.trim()) problems.push({ path: 'title', message: 'Enter a title' });
  if (!a.content.some(blockHasContent)) problems.push({ path: 'content', message: 'Write the description' });
  return problems;
}

function assertPublishable(a: Parameters<typeof publishProblems>[0]) {
  const problems = publishProblems(a);
  if (problems.length) throw new AppError('Finish the article before publishing it', 400, problems, 'ARTICLE_INCOMPLETE');
}

async function assertFeaturedRoom(exceptId?: Types.ObjectId) {
  const count = await KnowledgeArticle.countDocuments({ ...NOT_TRASHED_FILTER, featured: true, status: { $ne: 'archived' }, ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
  if (count >= MAX_FEATURED) throw AppError.conflict(`At most ${MAX_FEATURED} articles can be featured. Unfeature one first.`);
}

const categoryRef = (c: IKnowledgeCategory | null | undefined) => (c ? { id: String(c._id), name: c.name, slug: c.slug, isEnabled: c.isEnabled } : null);

const blocksOf = (blocks: IKnowledgeBlock[] | undefined) =>
  (blocks ?? []).map((b) => ({
    type: b.type,
    text: b.text,
    level: b.level,
    ordered: b.ordered,
    items: [...b.items],
    cite: b.cite,
    url: b.url,
    alt: b.alt,
    caption: b.caption,
    rows: b.rows.map((r) => [...r]),
  }));

/** An article as the admin screens read it. */
function serializeAdmin(a: IKnowledgeArticle, category: IKnowledgeCategory | null) {
  return {
    id: String(a._id),
    title: a.title,
    slug: a.slug,
    shortDescription: a.shortDescription,
    excerpt: a.excerpt,
    content: blocksOf(a.content),
    contentHi: blocksOf(a.contentHi),
    category: categoryRef(category),
    subCategory: a.subCategory,
    coverImage: a.coverImage,
    imageAlt: a.imageAlt,
    imageCredit: creditOf(a.imageCredit),
    images: picturesOf(a).map((p) => ({ url: p.url, alt: p.alt, credit: creditOf(p.credit) })),
    eventDate: a.eventDate,
    endDate: a.endDate,
    eventDateLabel: a.eventDateLabel,
    location: a.location,
    place: a.place ? { latitude: a.place.latitude, longitude: a.place.longitude, region: a.place.region, country: a.place.country, bounds: [...a.place.bounds] } : null,
    people: [...a.people],
    tags: [...a.tags],
    importantFacts: [...a.importantFacts],
    timeline: a.timeline.map((t) => ({ date: t.date, title: t.title, description: t.description })),
    source: a.source,
    sourceUrl: a.sourceUrl,
    status: a.status,
    isEnabled: a.isEnabled,
    featured: a.featured,
    readingMinutes: a.readingMinutes,
    publishedAt: a.publishedAt,
    archivedAt: a.archivedAt,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

const creditOf = (c: IKnowledgeImageCredit | null | undefined) => (c ? { provider: c.provider, author: c.author, license: c.license, licenseUrl: c.licenseUrl, sourceUrl: c.sourceUrl } : null);

async function respondArticle(res: Response, a: IKnowledgeArticle, status = 200, message?: string) {
  const category = await KnowledgeCategory.findById(a.category);
  sendSuccess(res, serializeAdmin(a, category), status, undefined, message);
}

function audit(req: Request, action: ActivityAction, target: { _id: Types.ObjectId; title?: string; name?: string }, verb: string, metadata: Record<string, unknown> = {}) {
  const name = target.title ?? target.name ?? '';
  const what = target.title !== undefined ? 'article' : 'category';
  return logActivity(req, {
    action,
    targetType: 'content',
    targetId: target._id,
    targetName: name,
    message: `${verb} knowledge ${what} “${name}”`,
    metadata: { module: 'knowledge', ...metadata },
  });
}

// ------------------------------------------------------------------------------------ admin: categories

/** GET /admin/knowledge/categories — every category, with how many articles each holds. */
export const listCategories = asyncHandler(async (_req: Request, res: Response) => {
  const [categories, counts] = await Promise.all([
    KnowledgeCategory.find().sort({ order: 1, name: 1 }),
    KnowledgeArticle.aggregate<{ _id: Types.ObjectId; total: number; archived: number; published: number }>([
      { $addFields: { inTrash: { $gt: ['$trashedAt', null] } } },
      {
        $group: {
          _id: '$category',
          total: { $sum: { $cond: [{ $or: [{ $eq: ['$status', 'archived'] }, '$inTrash'] }, 0, 1] } },
          archived: { $sum: { $cond: [{ $or: [{ $eq: ['$status', 'archived'] }, '$inTrash'] }, 1, 0] } },
          published: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'published'] }, '$isEnabled', { $not: ['$inTrash'] }] }, 1, 0] } },
        },
      },
    ]),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c]));
  sendSuccess(
    res,
    categories.map((c) => ({
      id: String(c._id),
      name: c.name,
      slug: c.slug,
      description: c.description,
      order: c.order,
      isEnabled: c.isEnabled,
      articles: byId.get(String(c._id))?.total ?? 0,
      /** Archived articles, and those in Trash, still belong to the category: it can be deleted only when this is 0 too. */
      archived: byId.get(String(c._id))?.archived ?? 0,
      live: byId.get(String(c._id))?.published ?? 0,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    })),
  );
});

/**
 * GET /admin/knowledge/categories/options — what the article form's picker offers: every category, then
 * the ready-made ones that don't exist yet (id null: choosing one creates it).
 */
export const categoryOptions = asyncHandler(async (_req: Request, res: Response) => {
  const categories = await KnowledgeCategory.find().sort({ order: 1, name: 1 });
  const readyMade = new Map(SUGGESTED_CATEGORIES.map((s) => [s.name.toLowerCase(), s]));
  const own = categories.map((c) => {
    const known = readyMade.get(c.name.toLowerCase());
    readyMade.delete(c.name.toLowerCase());
    return { id: String(c._id), name: c.name, description: c.description, isEnabled: c.isEnabled, keywords: known?.keywords ?? '' };
  });
  sendSuccess(res, [...own, ...[...readyMade.values()].map((s) => ({ id: null, name: s.name, description: s.description, isEnabled: true, keywords: s.keywords ?? '' }))]);
});

/** POST /admin/knowledge/categories */
export const createCategory = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as CreateCategoryInput;
  if (await KnowledgeCategory.exists({ name: { $regex: `^${escapeRegex(body.name)}$`, $options: 'i' } })) {
    throw AppError.conflict(`There is already a category called “${body.name}”`);
  }
  const last = await KnowledgeCategory.findOne().sort({ order: -1 });
  const category = await KnowledgeCategory.create({
    name: body.name,
    slug: await uniqueSlug('category', body.name),
    description: body.description,
    order: body.order ?? (last ? last.order + 1 : 0),
    isEnabled: body.isEnabled,
    createdBy: userId(req),
    updatedBy: userId(req),
  });
  await audit(req, 'knowledge_category_created', category, 'Created');
  sendSuccess(res, { id: String(category._id), name: category.name, slug: category.slug, description: category.description, order: category.order, isEnabled: category.isEnabled }, 201, undefined, 'Category created');
});

/** POST /admin/knowledge/categories/suggested — adds the suggested set (skips names that already exist). */
export const createSuggestedCategories = asyncHandler(async (req: Request, res: Response) => {
  const existing = await KnowledgeCategory.find({}, { name: 1, order: 1 });
  const names = new Set(existing.map((c) => c.name.toLowerCase()));
  let order = existing.reduce((m, c) => Math.max(m, c.order + 1), 0);
  const created: string[] = [];
  for (const s of SUGGESTED_CATEGORIES) {
    if (names.has(s.name.toLowerCase())) continue;
    const category = await KnowledgeCategory.create({
      name: s.name,
      slug: await uniqueSlug('category', s.name),
      description: s.description,
      order: order++,
      createdBy: userId(req),
      updatedBy: userId(req),
    });
    await audit(req, 'knowledge_category_created', category, 'Created');
    created.push(category.name);
  }
  sendSuccess(res, { created }, 201, undefined, created.length ? `Added ${created.length} categories` : 'All suggested categories already exist');
});

/** PATCH /admin/knowledge/categories/:id — rename, describe, reorder, switch on / off. */
export const updateCategory = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as UpdateCategoryInput;
  const category = await findCategory(String(req.params.id));
  if (body.name !== undefined && body.name.toLowerCase() !== category.name.toLowerCase()) {
    if (await KnowledgeCategory.exists({ _id: { $ne: category._id }, name: { $regex: `^${escapeRegex(body.name)}$`, $options: 'i' } })) {
      throw AppError.conflict(`There is already a category called “${body.name}”`);
    }
  }
  const was = category.isEnabled;
  if (body.name !== undefined) category.name = body.name;
  if (body.description !== undefined) category.description = body.description;
  if (body.order !== undefined) category.order = body.order;
  if (body.isEnabled !== undefined) category.isEnabled = body.isEnabled;
  category.updatedBy = userId(req);
  await category.save();
  await audit(req, 'knowledge_category_updated', category, was !== category.isEnabled ? (category.isEnabled ? 'Enabled' : 'Disabled') : 'Updated');
  sendSuccess(
    res,
    { id: String(category._id), name: category.name, slug: category.slug, description: category.description, order: category.order, isEnabled: category.isEnabled },
    200,
    undefined,
    was !== category.isEnabled ? (category.isEnabled ? 'Category enabled — its published articles are visible again' : 'Category disabled — its articles are hidden from visitors') : 'Category saved',
  );
});

/** DELETE /admin/knowledge/categories/:id — only an empty category (articles are never orphaned). */
export const deleteCategory = asyncHandler(async (req: Request, res: Response) => {
  const category = await findCategory(String(req.params.id));
  const used = await KnowledgeArticle.countDocuments({ category: category._id });
  if (used) throw AppError.conflict(`“${category.name}” still has ${used} article${used === 1 ? '' : 's'} (archived ones and those in Trash included). Move or delete them first.`);
  await KnowledgeCategory.deleteOne({ _id: category._id });
  await audit(req, 'knowledge_category_deleted', category, 'Deleted');
  sendSuccess(res, { id: String(category._id) }, 200, undefined, 'Category deleted');
});

// ------------------------------------------------------------------------------------ admin: articles

/**
 * The list's tabs. Besides "all", every article is in exactly one, so the counts add up; Trash is in
 * none. A draft is always under Drafts, switched on or off: visitors don't see it either way.
 */
const VIEW_FILTER: Record<ListArticlesQuery['view'], QueryFilter<IKnowledgeArticle>> = {
  all: { ...NOT_TRASHED_FILTER },
  published: { ...NOT_TRASHED_FILTER, status: 'published', isEnabled: true },
  draft: { ...NOT_TRASHED_FILTER, status: 'draft' },
  disabled: { ...NOT_TRASHED_FILTER, status: 'published', isEnabled: false },
  archived: { ...NOT_TRASHED_FILTER, status: 'archived' },
};

/** GET /admin/knowledge/page — the public page's heading and introduction, as shown now. */
export const knowledgePage = asyncHandler(async (_req: Request, res: Response) => {
  sendSuccess(res, await getKnowledgePage());
});

/** PUT /admin/knowledge/page — changes them; visitors see it on their next page load. */
export const updateKnowledgePage = asyncHandler(async (req: Request, res: Response) => {
  const { heading, intro } = req.body as KnowledgePageInput;
  const before = await getKnowledgePage();
  await SiteSetting.findOneAndUpdate({ key: 'knowledge' }, { $set: { heading, intro, updatedBy: userId(req) }, $setOnInsert: { key: 'knowledge' } }, { upsert: true, runValidators: true });
  const page = await getKnowledgePage();
  if (page.heading !== before.heading || page.intro !== before.intro) {
    await logActivity(req, { action: 'settings_updated', targetType: 'settings', targetName: 'Knowledge Hub page', message: 'Changed the Knowledge Hub page text', metadata: { setting: 'knowledge', previousHeading: before.heading, heading: page.heading } });
  }
  sendSuccess(res, page, 200, undefined, 'Page text saved');
});

/** GET /admin/knowledge/stats — the tab and dashboard counts, straight from the database. */
export const knowledgeStats = asyncHandler(async (_req: Request, res: Response) => {
  sendSuccess(res, await loadKnowledgeStats());
});

export async function loadKnowledgeStats() {
  const [total, published, drafts, disabled, archived, featured, categories] = await Promise.all([
    KnowledgeArticle.countDocuments(VIEW_FILTER.all),
    KnowledgeArticle.countDocuments(VIEW_FILTER.published),
    KnowledgeArticle.countDocuments(VIEW_FILTER.draft),
    KnowledgeArticle.countDocuments(VIEW_FILTER.disabled),
    KnowledgeArticle.countDocuments(VIEW_FILTER.archived),
    KnowledgeArticle.countDocuments({ ...NOT_TRASHED_FILTER, status: { $ne: 'archived' }, featured: true }),
    KnowledgeCategory.countDocuments(),
  ]);
  return { total, published, drafts, disabled, archived, featured, categories };
}

/** Category ids whose names match a search (so "music" finds every Music article). */
async function categoriesMatching(q: string) {
  const found = await KnowledgeCategory.find({ name: { $regex: escapeRegex(q), $options: 'i' } }, { _id: 1 });
  return found.map((c) => c._id);
}

/** Title, description, tags, people, place, sub-category, body text and category name. */
async function searchFilter(q: string): Promise<QueryFilter<IKnowledgeArticle>> {
  const rx = { $regex: escapeRegex(q), $options: 'i' };
  const categoryIds = await categoriesMatching(q);
  return {
    $or: [
      { title: rx },
      { shortDescription: rx },
      { tags: rx },
      { people: rx },
      { location: rx },
      { subCategory: rx },
      { eventDateLabel: rx },
      { 'content.text': rx },
      { 'content.items': rx },
      { 'contentHi.text': rx },
      { 'contentHi.items': rx },
      ...(categoryIds.length ? [{ category: { $in: categoryIds } }] : []),
    ],
  };
}

const ADMIN_SORT: Record<ListArticlesQuery['sort'], Record<string, SortOrder>> = {
  recent: { updatedAt: -1, _id: -1 },
  oldest: { updatedAt: 1, _id: 1 },
  title: { title: 1, _id: 1 },
  eventDate: { eventDate: 1, _id: 1 },
  eventDateDesc: { eventDate: -1, _id: -1 },
  published: { publishedAt: -1, _id: -1 },
};

/**
 * One sorted page of list rows (no bodies). Sorting by the event date puts articles that have none
 * last in both directions — MongoDB alone would put them first when ascending.
 */
async function sortedPage(match: QueryFilter<IKnowledgeArticle>, sort: Record<string, SortOrder>, skip: number, limit: number): Promise<Array<HydratedDocument<ArticleSummary>>> {
  const projection = { content: 0, contentHi: 0, timeline: 0, importantFacts: 0 } as const;
  if (!('eventDate' in sort)) return (await KnowledgeArticle.find(match, projection).sort(sort).skip(skip).limit(limit)) as unknown as Array<HydratedDocument<ArticleSummary>>;
  const docs = await KnowledgeArticle.aggregate<IKnowledgeArticle>([
    { $match: match as PipelineStage.Match['$match'] },
    { $addFields: { _noDate: { $cond: [{ $ifNull: ['$eventDate', false] }, 0, 1] } } },
    { $sort: { _noDate: 1, ...(sort as Record<string, 1 | -1>) } },
    { $skip: skip },
    { $limit: limit },
    { $project: { ...projection, _noDate: 0 } },
  ]);
  return docs.map((d) => KnowledgeArticle.hydrate(d)) as unknown as Array<HydratedDocument<ArticleSummary>>;
}

/** GET /admin/knowledge/articles — one tab of the list, filtered, sorted and paged (no article bodies). */
export const listArticles = asyncHandler(async (req: Request, res: Response) => {
  const q = req.query as unknown as ListArticlesQuery;
  const and: QueryFilter<IKnowledgeArticle>[] = [VIEW_FILTER[q.view]];
  if (q.status !== 'any') and.push({ status: q.status });
  if (q.enabled !== 'any') and.push({ isEnabled: q.enabled === 'enabled' });
  if (q.featured !== 'any') and.push({ featured: q.featured === 'yes' });
  if (q.category) and.push({ category: new Types.ObjectId(q.category) });
  if (q.from || q.to) {
    const range: Record<string, Date> = {};
    // Event dates are calendar days (stored at UTC midnight). The other dates are moments: their days
    // are the admin's own, so the range moves by the browser's offset (minutes, as getTimezoneOffset).
    const shift = q.dateField === 'eventDate' ? 0 : q.tz * 60_000;
    if (q.from) range.$gte = new Date(new Date(`${q.from}T00:00:00.000Z`).getTime() + shift);
    if (q.to) range.$lte = new Date(new Date(`${q.to}T23:59:59.999Z`).getTime() + shift);
    if (q.dateField === 'eventDate') {
      // Something that went on for years matches every part of them: World War II is found under 1941.
      if (range.$lte) and.push({ eventDate: { $lte: range.$lte, $ne: null } });
      if (range.$gte) and.push({ $or: [{ endDate: { $gte: range.$gte } }, { endDate: null, eventDate: { $gte: range.$gte } }] });
    } else and.push({ [q.dateField]: range });
  }
  if (q.q) and.push(await searchFilter(q.q));
  const match: QueryFilter<IKnowledgeArticle> = { $and: and };

  const [rows, total] = await Promise.all([
    sortedPage(match, ADMIN_SORT[q.sort], (q.page - 1) * q.limit, q.limit),
    KnowledgeArticle.countDocuments(match),
  ]);
  const categories = await KnowledgeCategory.find({ _id: { $in: [...new Set(rows.map((r) => String(r.category)))] } });
  const byId = new Map(categories.map((c) => [String(c._id), c]));
  sendSuccess(
    res,
    rows.map((a) => ({
      id: String(a._id),
      title: a.title,
      slug: a.slug,
      shortDescription: a.shortDescription || a.excerpt,
      category: categoryRef(byId.get(String(a.category))),
      subCategory: a.subCategory,
      coverImage: a.coverImage,
      imageAlt: a.imageAlt,
      eventDate: a.eventDate,
      endDate: a.endDate,
      eventDateLabel: a.eventDateLabel,
      status: a.status,
      isEnabled: a.isEnabled,
      featured: a.featured,
      publishedAt: a.publishedAt,
      archivedAt: a.archivedAt,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    })),
    200,
    { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
  );
});

/** GET /admin/knowledge/articles/:id — one article in full (any status, disabled ones too). */
export const getArticle = asyncHandler(async (req: Request, res: Response) => {
  await respondArticle(res, await findArticle(String(req.params.id)));
});

/** The pictures a save asks for. One that only knows of a cover (no `images`) changes the cover alone. */
function picturesFrom(body: UpdateArticleInput, saved?: IKnowledgeArticle): IKnowledgePicture[] {
  if (body.images) return body.images;
  if (!body.coverImage) return [];
  const cover = { url: body.coverImage, alt: body.imageAlt, credit: body.imageCredit };
  const had = saved ? picturesOf(saved) : [];
  return [cover, ...had.slice(1).filter((p) => p.url !== cover.url)];
}

function articleFields(body: UpdateArticleInput, saved?: IKnowledgeArticle) {
  const images = picturesFrom(body, saved);
  return {
    title: body.title,
    shortDescription: body.shortDescription,
    content: body.content,
    contentHi: body.contentHi ?? saved?.contentHi ?? [],
    category: new Types.ObjectId(body.category),
    subCategory: body.subCategory,
    images,
    // The first picture is the cover: what lists, cards and the public page show.
    coverImage: images[0]?.url ?? '',
    imageAlt: images[0]?.alt ?? '',
    imageCredit: images[0]?.credit ?? null,
    eventDate: body.eventDate,
    endDate: body.endDate,
    eventDateLabel: body.eventDateLabel,
    location: body.location,
    // A position belongs to the location it was found for.
    place: body.location ? body.place : null,
    people: body.people,
    tags: body.tags,
    importantFacts: body.importantFacts,
    timeline: body.timeline,
    source: body.source,
    sourceUrl: body.sourceUrl,
    isEnabled: body.isEnabled,
  };
}

/** POST /admin/knowledge/articles — a draft, or published straight away when it is complete. */
export const createArticle = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as CreateArticleInput;
  await assertCategory(body.category);
  const publish = body.status === 'published';
  if (publish) assertPublishable(body);
  if (body.featured) await assertFeaturedRoom();
  const article = await KnowledgeArticle.create({
    ...articleFields(body),
    slug: await uniqueSlug('article', body.title),
    status: body.status,
    featured: body.featured,
    publishedAt: publish ? new Date() : null,
    createdBy: userId(req),
    updatedBy: userId(req),
  });
  await audit(req, publish ? 'knowledge_article_published' : 'knowledge_article_created', article, publish ? 'Created and published' : 'Created');
  await respondArticle(res, article, 201, publish ? 'Article published' : 'Draft saved');
});

/**
 * PATCH /admin/knowledge/articles/:id — saves the whole article and, when `status` is sent, publishes
 * it or takes it back to draft in the same step. A published article must be complete (saving an
 * incomplete one is refused rather than silently unpublished).
 */
export const updateArticle = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as UpdateArticleInput;
  const article = await findArticle(String(req.params.id));
  await assertCategory(body.category);
  const was = article.status;
  if (was === 'archived' && body.status) throw AppError.conflict('Restore this article before changing its visibility');
  const status = body.status ?? was;
  if (status === 'published') assertPublishable(body);
  if (body.featured && !article.featured) {
    if (article.status === 'archived') throw AppError.badRequest('An archived article cannot be featured. Restore it first.');
    await assertFeaturedRoom(article._id);
  }
  article.set({ ...articleFields(body, article), status, featured: was === 'archived' ? false : body.featured, updatedBy: userId(req) });
  if (status === 'published' && was !== 'published') article.publishedAt = new Date();
  await article.save();
  const change = status === was ? null : status === 'published' ? TRANSITION_LOG.publish : TRANSITION_LOG.unpublish;
  await audit(req, change?.action ?? 'knowledge_article_updated', article, change ? `Updated and ${change.verb.toLowerCase()}` : 'Updated');
  await respondArticle(res, article, 200, change?.message ?? 'Changes saved');
});

const TRANSITIONS: Record<'publish' | 'unpublish' | 'archive' | 'restore', { from: KnowledgeStatus[]; to: KnowledgeStatus; refuse: string }> = {
  publish: { from: ['draft', 'published'], to: 'published', refuse: 'An archived article must be restored before it can be published' },
  unpublish: { from: ['published'], to: 'draft', refuse: 'Only a published article can be unpublished' },
  archive: { from: ['draft', 'published', 'archived'], to: 'archived', refuse: '' },
  restore: { from: ['archived'], to: 'draft', refuse: 'Only an archived article can be restored' },
};

const TRANSITION_LOG: Record<keyof typeof TRANSITIONS, { action: ActivityAction; verb: string; message: string }> = {
  publish: { action: 'knowledge_article_published', verb: 'Published', message: 'Article published' },
  unpublish: { action: 'knowledge_article_unpublished', verb: 'Unpublished', message: 'Article unpublished — it is a draft again' },
  archive: { action: 'knowledge_article_archived', verb: 'Archived', message: 'Article archived' },
  restore: { action: 'knowledge_article_restored', verb: 'Restored', message: 'Article restored as a draft' },
};

function transition(kind: keyof typeof TRANSITIONS) {
  return asyncHandler(async (req: Request, res: Response) => {
    const article = await findArticle(String(req.params.id));
    const rule = TRANSITIONS[kind];
    if (!rule.from.includes(article.status)) throw AppError.conflict(rule.refuse);
    if (kind === 'publish') {
      if (!(await KnowledgeCategory.exists({ _id: article.category }))) throw AppError.badRequest('Choose a category before publishing');
      assertPublishable(article);
    }
    if (article.status !== rule.to) {
      article.status = rule.to;
      if (kind === 'publish') article.publishedAt = new Date();
      if (kind === 'archive') {
        article.archivedAt = new Date();
        article.archivedBy = userId(req);
        article.featured = false;
      }
      if (kind === 'restore') {
        article.archivedAt = null;
        article.restoredAt = new Date();
        article.restoredBy = userId(req);
      }
      article.updatedBy = userId(req);
      await article.save();
      await audit(req, TRANSITION_LOG[kind].action, article, TRANSITION_LOG[kind].verb);
    }
    await respondArticle(res, article, 200, TRANSITION_LOG[kind].message);
  });
}

export const publishArticle = transition('publish');
export const unpublishArticle = transition('unpublish');
export const archiveArticle = transition('archive');
export const restoreArticle = transition('restore');

/** PATCH /admin/knowledge/articles/:id/enabled — the visitor switch; applies at once, status unchanged. */
export const setArticleEnabled = asyncHandler(async (req: Request, res: Response) => {
  const article = await findArticle(String(req.params.id));
  const { isEnabled } = req.body as { isEnabled: boolean };
  if (article.isEnabled !== isEnabled) {
    article.isEnabled = isEnabled;
    article.updatedBy = userId(req);
    await article.save();
    await audit(req, isEnabled ? 'knowledge_article_enabled' : 'knowledge_article_disabled', article, isEnabled ? 'Enabled' : 'Disabled');
  }
  await respondArticle(res, article, 200, isEnabled ? 'Article enabled' : 'Article disabled — hidden from visitors');
});

/** PATCH /admin/knowledge/articles/:id/featured — never for an archived article; at most MAX_FEATURED. */
export const setArticleFeatured = asyncHandler(async (req: Request, res: Response) => {
  const article = await findArticle(String(req.params.id));
  const { featured } = req.body as { featured: boolean };
  if (featured && !article.featured) {
    if (article.status === 'archived') throw AppError.badRequest('An archived article cannot be featured. Restore it first.');
    await assertFeaturedRoom(article._id);
  }
  if (article.featured !== featured) {
    article.featured = featured;
    article.updatedBy = userId(req);
    await article.save();
    // Two "feature" clicks at once can both pass the check above: count again, and step back if over.
    if (featured && (await KnowledgeArticle.countDocuments({ ...NOT_TRASHED_FILTER, featured: true, status: { $ne: 'archived' } })) > MAX_FEATURED) {
      await KnowledgeArticle.updateOne({ _id: article._id }, { $set: { featured: false } });
      throw AppError.conflict(`At most ${MAX_FEATURED} articles can be featured. Unfeature one first.`);
    }
    await audit(req, featured ? 'knowledge_article_featured' : 'knowledge_article_unfeatured', article, featured ? 'Featured' : 'Unfeatured');
  }
  const note = featured && (article.status !== 'published' || !article.isEnabled) ? ' It shows in Featured once it is published and enabled.' : '';
  await respondArticle(res, article, 200, (featured ? 'Article featured.' : 'Removed from Featured.') + note);
});

// ------------------------------------------------------------------------------------ admin: images

/** GET /admin/knowledge/image-suggestions?q= — candidate cover pictures for a title (licence and author included). */
export const imageSuggestions = asyncHandler(async (req: Request, res: Response) => {
  const { q, limit } = req.query as unknown as { q: string; limit: number };
  const provider = getImageSearchProvider();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  // The admin kept typing and the browser dropped this request: stop asking the provider.
  const gone = () => !res.writableEnded && controller.abort();
  res.on('close', gone);
  try {
    const results = await suggestImages(q, limit, controller.signal);
    sendSuccess(res, { provider: provider.name, results });
  } catch (err) {
    if (res.destroyed) return;
    logger.warn(`[knowledge] image suggestions failed: ${err instanceof Error ? err.message : String(err)}`);
    throw AppError.unavailable(`Image suggestions from ${provider.name} are not available right now. You can still upload your own picture.`, 'IMAGE_SEARCH_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
});

/** POST /admin/knowledge/description — a description written from the title's own source, its dates checked. Saves nothing. */
export const generateDescription = asyncHandler(async (req: Request, res: Response) => {
  const { title, images } = req.body as DescribeArticleInput;
  await answerFromAi(res, 'description', 'The description could not be generated right now. Please try again in a minute.', (signal) => describeArticle({ title, pictures: images }, signal));
});

/** POST /admin/knowledge/translation — the description in Hindi, its dates and figures compared with the original. Saves nothing. */
export const translateDescription = asyncHandler(async (req: Request, res: Response) => {
  const { content } = req.body as TranslateArticleInput;
  await answerFromAi(res, 'translation', 'The description could not be translated right now. Please try again in a minute.', (signal) => translateToHindi(content, signal));
});

/** POST /admin/translation — any other description of the admin panel, to Hindi or English. Saves nothing. */
export const translatePlainText = asyncHandler(async (req: Request, res: Response) => {
  const { text, to } = req.body as TranslateTextInput;
  await answerFromAi(res, 'translation', 'The description could not be translated right now. Please try again in a minute.', (signal) => translateText(text, to, signal));
});

/** POST /admin/knowledge/dates — when the title's subject began and ended, as its source states it. Saves nothing. */
export const lookUpDates = asyncHandler(async (req: Request, res: Response) => {
  const input = req.body as ArticleDatesInput;
  await answerFromAi(res, 'dates', 'The dates could not be looked up right now. Please try again in a minute.', (signal) => findDates(input, signal));
});

/** Sends what `run` finds, within the time a hosted request may take; stops it when the browser leaves. */
async function answerFromAi(res: Response, what: string, failed: string, run: (signal: AbortSignal) => Promise<unknown>) {
  const controller = new AbortController();
  // Below the minute a hosted request may take.
  const timer = setTimeout(() => controller.abort(), 55_000);
  res.on('close', () => !res.writableEnded && controller.abort());
  const stopped = new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(new Error('stopped')), { once: true }));
  try {
    sendSuccess(res, await Promise.race([run(controller.signal), stopped]));
  } catch (err) {
    if (res.destroyed) return;
    if (err instanceof AppError) throw err;
    if (err instanceof DescribeError) {
      if (err.code === 'NO_SOURCE' || err.code === 'NOT_TRANSLATABLE') throw new AppError(err.message, 422, undefined, err.code);
      throw AppError.unavailable(err.message, err.code);
    }
    logger.warn(`[knowledge] ${what} failed: ${err instanceof Error ? err.message : String(err)}`);
    throw AppError.unavailable(failed, 'AI_FAILED');
  } finally {
    clearTimeout(timer);
  }
}

/** GET /admin/knowledge/title-suggestions?q= — names of real subjects matching what was typed. */
export const titleSuggestions = asyncHandler(async (req: Request, res: Response) => {
  const { q, limit } = req.query as unknown as { q: string; limit: number };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);
  // The admin kept typing and the browser dropped this request: stop asking the provider.
  res.on('close', () => !res.writableEnded && controller.abort());
  try {
    sendSuccess(res, { provider: titleProviderName(), results: await suggestTitles(q, limit, controller.signal) });
  } catch (err) {
    if (res.destroyed) return;
    logger.warn(`[knowledge] title suggestions failed: ${err instanceof Error ? err.message : String(err)}`);
    throw AppError.unavailable('Title suggestions are not available right now. You can still type your own title.', 'TITLE_SEARCH_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
});

/** GET /admin/knowledge/locations?q= — places matching what was typed, with coordinates, region and country. */
export const locationSuggestions = asyncHandler(async (req: Request, res: Response) => {
  const { q, limit } = req.query as unknown as { q: string; limit: number };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  // The admin kept typing and the browser dropped this request: stop asking the provider.
  res.on('close', () => !res.writableEnded && controller.abort());
  try {
    sendSuccess(res, { provider: locationProviderName(), results: await suggestLocations(q, limit, controller.signal) });
  } catch (err) {
    if (res.destroyed) return;
    logger.warn(`[knowledge] location search failed: ${err instanceof Error ? err.message : String(err)}`);
    throw AppError.unavailable('Location search is not available right now. You can still type the location.', 'LOCATION_SEARCH_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
});

/** POST /admin/knowledge/images — an uploaded picture, scaled to at most 1600×1000 WebP. */
export const uploadKnowledgeImage = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw AppError.badRequest('Choose an image to upload');
  sendSuccess(res, await storeContentImage(req.file.buffer, ARTICLE_IMAGE), 201, undefined, 'Image uploaded');
});

/** POST /admin/knowledge/images/import — keeps a suggested picture: downloaded from the provider's host, optimised, stored here. */
export const importKnowledgeImage = asyncHandler(async (req: Request, res: Response) => {
  const { url } = req.body as { url: string };
  let data: Buffer;
  try {
    data = await downloadSuggestedImage(url);
  } catch (err) {
    if (err instanceof ImageImportError) throw AppError.badRequest(err.message);
    throw err;
  }
  sendSuccess(res, await storeContentImage(data, ARTICLE_IMAGE), 201, undefined, 'Image added');
});

// ------------------------------------------------------------------------------------ public

/** What visitors may see: published, enabled, in an enabled category, not in Trash. */
async function publicFilter(): Promise<QueryFilter<IKnowledgeArticle>> {
  const enabled = await KnowledgeCategory.find({ isEnabled: true }, { _id: 1 });
  return { ...NOT_TRASHED_FILTER, status: 'published', isEnabled: true, category: { $in: enabled.map((c) => c._id) } };
}

/** A list row: everything but the body (lists never load article bodies). */
type ArticleSummary = Omit<IKnowledgeArticle, 'content' | 'contentHi' | 'images' | 'timeline' | 'importantFacts'>;
const LIST_PROJECTION = { content: 0, contentHi: 0, images: 0, timeline: 0, importantFacts: 0 } as const;
const summaries = (docs: unknown) => docs as ArticleSummary[];

function publicCard(a: ArticleSummary, category: IKnowledgeCategory | undefined) {
  return {
    slug: a.slug,
    title: a.title,
    /** The card's text: the opening of the description, or an older article's hand-written summary when it has none. */
    shortDescription: a.excerpt || a.shortDescription,
    coverImage: a.coverImage,
    imageAlt: a.imageAlt || a.title,
    category: category ? { name: category.name, slug: category.slug } : null,
    subCategory: a.subCategory,
    eventDate: a.eventDate,
    endDate: a.endDate,
    eventDateLabel: a.eventDateLabel,
    location: a.location,
    featured: a.featured,
    readingMinutes: a.readingMinutes,
    publishedAt: a.publishedAt,
  };
}
export type PublicKnowledgeCard = ReturnType<typeof publicCard>;

async function cardsOf(articles: ArticleSummary[]) {
  const categories = await KnowledgeCategory.find({ _id: { $in: [...new Set(articles.map((a) => String(a.category)))] } });
  const byId = new Map(categories.map((c) => [String(c._id), c]));
  return articles.map((a) => publicCard(a, byId.get(String(a.category))));
}

const PUBLIC_SORT: Record<PublicArticlesQuery['sort'], Record<string, SortOrder>> = {
  latest: { publishedAt: -1, _id: -1 },
  'oldest-event': { eventDate: 1, _id: 1 },
  'newest-event': { eventDate: -1, _id: -1 },
  title: { title: 1, _id: 1 },
};

/** The hub page: enabled categories (with counts), the featured row, and one page of articles. */
export async function loadPublicKnowledge(query: PublicArticlesQuery) {
  const base = await publicFilter();
  const categories = await KnowledgeCategory.find({ isEnabled: true }).sort({ order: 1, name: 1 });
  const counts = await KnowledgeArticle.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: base }, { $group: { _id: '$category', n: { $sum: 1 } } }]);
  const countOf = new Map(counts.map((c) => [String(c._id), c.n]));
  const active = query.category ? categories.find((c) => c.slug === query.category) : undefined;

  const and: QueryFilter<IKnowledgeArticle>[] = [base];
  if (query.category) and.push({ category: active ? active._id : new Types.ObjectId() });
  if (query.q) and.push(await searchFilter(query.q));
  const match: QueryFilter<IKnowledgeArticle> = { $and: and };
  const [page, rows, total, featured] = await Promise.all([
    getKnowledgePage(),
    sortedPage(match, PUBLIC_SORT[query.sort], (query.page - 1) * query.limit, query.limit),
    KnowledgeArticle.countDocuments(match),
    KnowledgeArticle.find({ ...base, featured: true }, LIST_PROJECTION).sort({ publishedAt: -1, _id: -1 }).limit(MAX_FEATURED),
  ]);
  return {
    page,
    categories: categories
      .map((c) => ({ name: c.name, slug: c.slug, description: c.description, count: countOf.get(String(c._id)) ?? 0 }))
      .filter((c) => c.count > 0 || c.slug === query.category),
    activeCategory: active ? { name: active.name, slug: active.slug, description: active.description } : null,
    featured: await cardsOf(summaries(featured)),
    articles: await cardsOf(summaries(rows)),
    meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}

/** One article for visitors, with related ones (same category or shared tags). 404 for anything not public. */
export async function loadPublicArticle(slug: string) {
  const base = await publicFilter();
  const article = await KnowledgeArticle.findOne({ ...base, slug });
  if (!article) throw AppError.notFound('Article not found');
  const category = await KnowledgeCategory.findById(article.category);
  const candidates = await KnowledgeArticle.find(
    { ...base, _id: { $ne: article._id }, $or: [{ category: article.category }, ...(article.tags.length ? [{ tags: { $in: article.tags } }] : [])] },
    LIST_PROJECTION,
  )
    .sort({ publishedAt: -1 })
    .limit(24);
  const score = (a: ArticleSummary) => a.tags.filter((t) => article.tags.includes(t)).length * 2 + (String(a.category) === String(article.category) ? 1 : 0);
  const related = summaries(candidates).sort((a, b) => score(b) - score(a)).slice(0, 4);
  return {
    article: {
      ...publicCard(article, category ?? undefined),
      // The page shows the description itself: only a hand-written summary is worth showing above it.
      shortDescription: article.shortDescription,
      excerpt: article.shortDescription || article.excerpt,
      content: blocksOf(article.content),
      contentHi: blocksOf(article.contentHi),
      people: [...article.people],
      tags: [...article.tags],
      importantFacts: [...article.importantFacts],
      timeline: article.timeline.map((t) => ({ date: t.date, title: t.title, description: t.description })),
      imageCredit: creditOf(article.imageCredit),
      source: article.source,
      sourceUrl: article.sourceUrl,
      updatedAt: article.updatedAt,
    },
    related: await cardsOf(related),
  };
}

export const publicKnowledge = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache');
  sendSuccess(res, await loadPublicKnowledge(req.query as unknown as PublicArticlesQuery));
});

/** Translations being made for readers, so that many asking at once cost one; and when one last failed. */
const translations = new Map<string, Promise<ReturnType<typeof blocksOf>>>();
const failedAt = new Map<string, number>();
const RETRY_AFTER_MS = 60_000;

/**
 * A public article's description in Hindi. One without it is translated the first time a reader asks,
 * and kept — only from what is published, and never over a Hindi text an administrator saved meanwhile.
 */
export async function loadPublicHindi(slug: string, translate: (blocks: IKnowledgeBlock[], signal: AbortSignal) => Promise<TranslatedDescription> = translateToHindi) {
  const article = await KnowledgeArticle.findOne({ ...(await publicFilter()), slug });
  if (!article) throw AppError.notFound('Article not found');
  if (article.contentHi?.length) return blocksOf(article.contentHi);
  // The text as it is now: a changed one is a new question.
  const key = `${String(article._id)}:${article.updatedAt.getTime()}`;
  const running = translations.get(key);
  if (running) return running;
  if (Date.now() - (failedAt.get(key) ?? 0) < RETRY_AFTER_MS) throw new DescribeError('AI_FAILED', 'The Hindi version is not available right now. Please try again in a minute.');
  const job = (async () => {
    const { content } = await translate(blocksOf(article.content), AbortSignal.timeout(50_000));
    // Not an edit: the article's own "last updated" stays.
    await KnowledgeArticle.updateOne({ _id: article._id, updatedAt: article.updatedAt, 'contentHi.0': { $exists: false } }, { $set: { contentHi: content } }, { timestamps: false });
    return blocksOf(content);
  })();
  translations.set(key, job);
  try {
    const content = await job;
    failedAt.delete(key);
    return content;
  } catch (err) {
    if (failedAt.size > 500) failedAt.clear();
    failedAt.set(key, Date.now());
    throw err;
  } finally {
    translations.delete(key);
  }
}

/** POST /content/knowledge/articles/:slug/hindi — for the page's language switch. */
export const publicArticleHindi = asyncHandler(async (req: Request, res: Response) => {
  await answerFromAi(res, 'Hindi for a reader', 'The Hindi version is not available right now. Please try again in a minute.', async () => {
    try {
      return { content: await loadPublicHindi(String(req.params.slug)) };
    } catch (err) {
      // Server setup is not a visitor's concern.
      if (err instanceof DescribeError) throw new DescribeError(err.code, 'The Hindi version is not available right now. Please try again later.');
      throw err;
    }
  });
});

export const publicArticle = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache');
  sendSuccess(res, await loadPublicArticle(String(req.params.slug)));
});
