import { Schema, model, Types, type Document } from 'mongoose';

/**
 * An article of the Knowledge Hub (Admin → Knowledge Hub; public at /history). Stored as structured
 * blocks, never as HTML: the content is rendered by the site's own components, so nothing an article
 * holds can inject markup or script. Inline emphasis inside a block's text is a small marker syntax
 * (**bold**, *italic*, [text](https://…)) that the renderer turns into elements.
 *
 * Lifecycle: draft → published (visitors see it) → back to draft (unpublish); anything → archived;
 * archived → draft (restore); archived → gone (permanent delete). Independently of that, `isEnabled`
 * is a switch: a disabled article is never shown to visitors, whatever its status — and neither is one
 * whose category is switched off.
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

export interface IKnowledgeArticle extends Document {
  _id: Types.ObjectId;
  title: string;
  /** Public address: /history/<slug>. Unique; fixed once made so shared links keep working. */
  slug: string;
  shortDescription: string;
  content: IKnowledgeBlock[];
  category: Types.ObjectId;
  subCategory: string;
  coverImage: string;
  imageAlt: string;
  imageCredit: IKnowledgeImageCredit | null;
  /** When it happened, for sorting and filtering; `eventDateLabel` is how it reads ("1939 – 1945"). */
  eventDate: Date | null;
  eventDateLabel: string;
  location: string;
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
    items: { type: [{ type: String, maxlength: 1000 }], default: [] },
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

const knowledgeArticleSchema = new Schema<IKnowledgeArticle>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true },
    shortDescription: { type: String, default: '', maxlength: 500 },
    content: { type: [blockSchema], default: [] },
    category: { type: Schema.Types.ObjectId, ref: 'KnowledgeCategory', required: true },
    subCategory: { type: String, default: '', maxlength: 80 },
    coverImage: { type: String, default: '', maxlength: 2000 },
    imageAlt: { type: String, default: '', maxlength: 300 },
    imageCredit: { type: creditSchema, default: null },
    eventDate: { type: Date, default: null },
    eventDateLabel: { type: String, default: '', maxlength: 120 },
    location: { type: String, default: '', maxlength: 200 },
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
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

knowledgeArticleSchema.pre('validate', function () {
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

export const KnowledgeArticle = model<IKnowledgeArticle>('KnowledgeArticle', knowledgeArticleSchema);
