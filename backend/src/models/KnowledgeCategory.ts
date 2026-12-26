import { Schema, model, Types, type Document } from 'mongoose';

/**
 * A category of the Knowledge Hub (History, General Knowledge, Science, Music, Culture, …). Managed by
 * administrators; switching one off hides every article in it from visitors at once, without touching
 * the articles themselves.
 */
export interface IKnowledgeCategory extends Document {
  _id: Types.ObjectId;
  name: string;
  /** Its public address segment: /knowledge?category=<slug>. Fixed once made, so links keep working. */
  slug: string;
  description: string;
  /** Display order on the public page and in the admin pickers (lowest first). */
  order: number;
  isEnabled: boolean;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const knowledgeCategorySchema = new Schema<IKnowledgeCategory>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true },
    description: { type: String, default: '', maxlength: 300 },
    order: { type: Number, default: 0 },
    isEnabled: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

knowledgeCategorySchema.index({ slug: 1 }, { unique: true });
knowledgeCategorySchema.index({ order: 1, name: 1 });

export const KnowledgeCategory = model<IKnowledgeCategory>('KnowledgeCategory', knowledgeCategorySchema);
