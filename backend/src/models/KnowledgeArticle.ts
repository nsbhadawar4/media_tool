import { Schema, model, Types, type Document } from 'mongoose';

/**
 * An article of the Knowledge Hub (Admin → Knowledge Hub; read at /knowledge). Stored as structured
 * blocks, never as HTML: the content is rendered by the site's own components, so nothing an article
 * holds can inject markup or script. Inline emphasis inside a block's text is a small marker syntax
 * (**bold**, *italic*, [text](https://…)) that the renderer turns into elements.
 *
 * Lifecycle: draft → published (visitors see it) → back to draft (unpublish); anything → archived;
 * archived → draft (restore). Independently of that, `isEnabled` is a switch: a disabled article is
 * never shown to visitors, whatever its status — and neither is one whose category is switched off.
 *
 * Deleting moves an article to the admin panel's Trash (adminLifecycleController, services/archive):
 * `trashedAt` is set, the status stays as it was, and every Knowledge Hub query leaves it out. Trash
 * restores it (an archived one as a draft) or deletes it for good.
 */
export const KNOWLEDGE_STATUSES = ['draft', 'published', 'archived'] as const;
export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];

export const KNOWLEDGE_BLOCK_TYPES = ['heading', 'paragraph', 'list', 'quote', 'image', 'table'] as const;
export type KnowledgeBlockType = (typeof KNOWLEDGE_BLOCK_TYPES)[number];

/** One block of an article's body. Which fields apply depends on `type`; the rest stay empty. */
export interface IKnowledgeBlock {
  type: KnowledgeBlockType;
  /** heading, paragraph, quote: the text (inline markers allowed, except in headings). */
  text: string;
  /** heading: 2 or 3. */
  level: number;
  /** list: numbered instead of bulleted. */
  ordered: boolean;
  /** list: its items. */
  items: string[];
  /** quote: who said it. image: credit line. */
  cite: string;
  /** image: its address (an upload of ours or an https link). */
  url: string;
  alt: string;
  caption: string;
  /** table: rows of cells; the first row is the header. */
  rows: string[][];
}

export interface IKnowledgeTimelineEntry {
  /** Free text, so "1945", "6 Aug 1945" and "c. 300 BCE" all work. */
  date: string;
  title: string;
  description: string;
}

/** Where a cover picture came from, for its credit line (required by most free licences). */
export interface IKnowledgeImageCredit {
  provider: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}

/** One of an article's pictures (at most MAX_ARTICLE_IMAGES). */
export const MAX_ARTICLE_IMAGES = 4;
export interface IKnowledgePicture {
  url: string;
  alt: string;
  credit: IKnowledgeImageCredit | null;
}

/** Where `location` is, when it was chosen from the place search (typed text alone has no position). */
export interface IKnowledgePlace {
  latitude: number;
  longitude: number;
  /** State, province or prefecture. */
  region: string;
  country: string;
  /** [west, south, east, north], for fitting the map to it. Empty when unknown. */
  bounds: number[];
}

export interface IKnowledgeArticle extends Document {
  _id: Types.ObjectId;
  title: string;
  /** Public address: /knowledge/<slug>. Unique; fixed once made so shared links keep working. */
  slug: string;
  /** A hand-written summary older articles have. The card shows `excerpt`, and this only when that is empty. */
  shortDescription: string;
  /** The opening of the description as plain text, worked out on every save (lists never load the body). */
  excerpt: string;
  /** The description: what the administrator writes, as blocks. */
  content: IKnowledgeBlock[];
  /** The description in Hindi, for readers who choose it. Empty: the article is in one language only. */
  contentHi: IKnowledgeBlock[];
  category: Types.ObjectId;
  subCategory: string;
  /** The chosen pictures, cover first. Empty in articles from before several could be chosen: see picturesOf. */
  images: IKnowledgePicture[];
  /** The cover (always the first of `images`), with its description and credit. */
  coverImage: string;
  imageAlt: string;
  imageCredit: IKnowledgeImageCredit | null;
  /** Start date: when it happened, or began. For sorting, filtering and display. */
  eventDate: Date | null;
  /** End date, only for something that went on for days or years. Never before the start date. */
  endDate: Date | null;
  /** A date a calendar can't hold ("c. 300 BCE"); shown instead of the start date when there is no end date. */
  eventDateLabel: string;
  /** The place's name as shown. Articles from before the place search have only this. */
  location: string;
  place: IKnowledgePlace | null;
  people: string[];
  tags: string[];
  importantFacts: string[];
  timeline: IKnowledgeTimelineEntry[];
  source: string;
  sourceUrl: string;
  status: KnowledgeStatus;
  isEnabled: boolean;
  featured: boolean;
  /** Minutes to read (200 words a minute), worked out on every save so lists never load the body. */
  readingMinutes: number;
  publishedAt: Date | null;
  archivedAt: Date | null;
  archivedBy: Types.ObjectId | null;
  /** In Trash since (null: not in Trash). */
  trashedAt: Date | null;
  trashedBy: Types.ObjectId | null;
  restoredAt: Date | null;
  restoredBy: Types.ObjectId | null;
  /** Always the signed-in administrator, set on the server — never read from a request body. */
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const blockSchema = new Schema<IKnowledgeBlock>(
  {
    type: { type: String, enum: KNOWLEDGE_BLOCK_TYPES, required: true },
    text: { type: String, default: '', maxlength: 10000 },
    level: { type: Number, default: 2 },
    ordered: { type: Boolean, default: false },
    items: { type: [{ type: String, maxlength: 2000 }], default: [] },
    cite: { type: String, default: '', maxlength: 300 },
    url: { type: String, default: '', maxlength: 2000 },
    alt: { type: String, default: '', maxlength: 300 },
    caption: { type: String, default: '', maxlength: 500 },
    rows: { type: [[{ type: String, maxlength: 500 }]], default: [] },
  },
  { _id: false },
);

const timelineSchema = new Schema<IKnowledgeTimelineEntry>(
  {
    date: { type: String, default: '', maxlength: 60 },
    title: { type: String, default: '', maxlength: 200 },
    description: { type: String, default: '', maxlength: 1000 },
  },
  { _id: false },
);

const creditSchema = new Schema<IKnowledgeImageCredit>(
  {
    provider: { type: String, default: '', maxlength: 60 },
    author: { type: String, default: '', maxlength: 300 },
    license: { type: String, default: '', maxlength: 120 },
    licenseUrl: { type: String, default: '', maxlength: 2000 },
    sourceUrl: { type: String, default: '', maxlength: 2000 },
  },
  { _id: false },
);

const pictureSchema = new Schema<IKnowledgePicture>(
  {
    url: { type: String, required: true, maxlength: 2000 },
    alt: { type: String, default: '', maxlength: 300 },
    credit: { type: creditSchema, default: null },
  },
  { _id: false },
);

const placeSchema = new Schema<IKnowledgePlace>(
  {
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    region: { type: String, default: '', maxlength: 120 },
    country: { type: String, default: '', maxlength: 120 },
    bounds: { type: [Number], default: [] },
  },
  { _id: false },
);

const knowledgeArticleSchema = new Schema<IKnowledgeArticle>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true },
    shortDescription: { type: String, default: '', maxlength: 500 },
    excerpt: { type: String, default: '', maxlength: 300 },
    content: { type: [blockSchema], default: [] },
    contentHi: { type: [blockSchema], default: [] },
    category: { type: Schema.Types.ObjectId, ref: 'KnowledgeCategory', required: true },
    subCategory: { type: String, default: '', maxlength: 80 },
    images: { type: [pictureSchema], default: [] },
    coverImage: { type: String, default: '', maxlength: 2000 },
    imageAlt: { type: String, default: '', maxlength: 300 },
    imageCredit: { type: creditSchema, default: null },
    eventDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    eventDateLabel: { type: String, default: '', maxlength: 120 },
    location: { type: String, default: '', maxlength: 200 },
    place: { type: placeSchema, default: null },
    people: { type: [{ type: String, maxlength: 120 }], default: [] },
    tags: { type: [{ type: String, maxlength: 40 }], default: [] },
    importantFacts: { type: [{ type: String, maxlength: 500 }], default: [] },
    timeline: { type: [timelineSchema], default: [] },
    source: { type: String, default: '', maxlength: 300 },
    sourceUrl: { type: String, default: '', maxlength: 2000 },
    status: { type: String, enum: KNOWLEDGE_STATUSES, default: 'draft' },
    isEnabled: { type: Boolean, default: true },
    featured: { type: Boolean, default: false },
    readingMinutes: { type: Number, default: 1 },
    publishedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    trashedAt: { type: Date, default: null },
    trashedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    restoredAt: { type: Date, default: null },
    restoredBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

/** An article's pictures, cover first — for one saved before several could be chosen, just its cover. */
export function picturesOf(a: Pick<IKnowledgeArticle, 'images' | 'coverImage' | 'imageAlt' | 'imageCredit'>): IKnowledgePicture[] {
  if (a.images?.length) return a.images;
  return a.coverImage ? [{ url: a.coverImage, alt: a.imageAlt, credit: a.imageCredit }] : [];
}

/** Text without the inline markers: "**1945** [link](https://…)" → "1945 link"; "\\*" is a plain asterisk. */
export function plainText(text: string): string {
  const escaped: string[] = [];
  return text
    .replace(/\\([*[\]\\])/g, (_all, c: string) => `\uE000${escaped.push(c) - 1}\uE001`)
    .replace(/\[([^\]]+)\]\((?:[^()\s]|\([^()\s]*\))+\)/g, '$1')
    .replace(/\*\*(\S.*?)\*\*/gs, '$1')
    .replace(/\*(\S[^*]*)\*/g, '$1')
    .replace(/\uE000(\d+)\uE001/g, (_all, i: string) => escaped[Number(i)] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first 240 characters or so of the description, cut at a word. */
export function excerptOf(blocks: Array<Pick<IKnowledgeBlock, 'type' | 'text' | 'items'>>): string {
  const text = blocks
    .filter((b) => b.type === 'paragraph' || b.type === 'quote' || b.type === 'list')
    .flatMap((b) => [b.text, ...b.items])
    .map(plainText)
    .filter(Boolean)
    .join(' ');
  if (text.length <= 240) return text;
  const cut = text.slice(0, 240);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 160)).replace(/[\s,;:.–—-]+$/, '')}…`;
}

knowledgeArticleSchema.pre('validate', function () {
  this.excerpt = excerptOf(this.content);
  const words = [
    this.shortDescription,
    ...this.content.flatMap((b) => [b.text, ...b.items, b.caption, ...b.rows.flat()]),
    ...this.importantFacts,
    ...this.timeline.flatMap((t) => [t.title, t.description]),
  ]
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  this.readingMinutes = Math.max(1, Math.round(words / 200));
});

knowledgeArticleSchema.index({ slug: 1 }, { unique: true });
// The admin list (tabs, filters, newest first) and the public list (published + enabled, by category).
knowledgeArticleSchema.index({ status: 1, isEnabled: 1, updatedAt: -1 });
knowledgeArticleSchema.index({ status: 1, isEnabled: 1, category: 1, publishedAt: -1 });
knowledgeArticleSchema.index({ status: 1, isEnabled: 1, featured: 1, publishedAt: -1 });
knowledgeArticleSchema.index({ eventDate: -1 });
knowledgeArticleSchema.index({ tags: 1 });
knowledgeArticleSchema.index({ trashedAt: 1 });

export const KnowledgeArticle = model<IKnowledgeArticle>('KnowledgeArticle', knowledgeArticleSchema);
