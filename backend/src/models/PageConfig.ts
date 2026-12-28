import { Schema, model, Types, type Document } from 'mongoose';
import { PAGE_CATEGORIES, type PageCategory } from '../content/userPages';
import { PAGE_AUDIENCES, type PageAudience } from '../utils/audience';

/**
 * Whether one user-facing page is open to normal users (Admin → Manage Pages). Pages only: the
 * sections of the public home page are ContentItem entries and are managed separately.
 *
 * `enabled` is the administrator's; the rest is copied from the code registry (content/userPages.ts)
 * whenever it changes there.
 */
export interface IPageConfig extends Document {
  _id: Types.ObjectId;
  pageKey: string;
  title: string;
  description: string;
  route: string;
  icon: string;
  category: PageCategory;
  /** Which signed-in users the page is for, by age. */
  audience: PageAudience;
  enabled: boolean;
  sortOrder: number;
  /** Defined by the app's code: it can be switched, never removed. */
  isSystemPage: boolean;
  /** The administrator who last switched it; null while it is as the app added it. */
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const pageConfigSchema = new Schema<IPageConfig>(
  {
    pageKey: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    route: { type: String, required: true },
    icon: { type: String, default: '' },
    category: { type: String, enum: PAGE_CATEGORIES, required: true },
    audience: { type: String, enum: PAGE_AUDIENCES, default: 'all' },
    enabled: { type: Boolean, default: true },
    sortOrder: { type: Number, required: true },
    isSystemPage: { type: Boolean, default: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

export const PageConfig = model<IPageConfig>('PageConfig', pageConfigSchema);
