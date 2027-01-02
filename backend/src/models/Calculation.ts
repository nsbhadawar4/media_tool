import { Schema, model, Types, type Document } from 'mongoose';
import { lineTotal, totalsOf } from '../services/calculations/money';

/**
 * One calculation of Smart Calculation (/calculations): a bill read from a photo, or a list typed by
 * hand. Private to its owner: every query names `ownerId`, which only ever comes from the session.
 *
 * Amounts are whole numbers of the currency's smallest unit and quantities whole thousandths (see
 * services/calculations/money). The totals and counts are worked out on every save, never accepted
 * from a request. Something a bill doesn't clearly say is null, never a guess.
 */
export const CALCULATION_STATUSES = ['draft', 'processing', 'needs_review', 'completed', 'archived'] as const;
export type CalculationStatus = (typeof CALCULATION_STATUSES)[number];

/** How clearly a value was read. */
export const READ_CONFIDENCES = ['high', 'medium', 'low', 'unreadable'] as const;
export type ReadConfidence = (typeof READ_CONFIDENCES)[number];

/** Currencies with two decimals, as all the arithmetic assumes. */
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'NPR', 'BDT', 'PKR', 'LKR'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const PROCESSING_STEPS = ['received', 'reading', 'checking', 'done', 'failed'] as const;
export type ProcessingStep = (typeof PROCESSING_STEPS)[number];
/** unreadable: the photo. busy / failed: our side; the same photo may work later. unavailable: no AI is set up. */
export type ProcessingError = 'unreadable' | 'busy' | 'failed' | 'unavailable';

export interface ICalculationItem {
  _id: Types.ObjectId;
  name: string;
  quantityMilli: number | null;
  /** "kg", "pcs"… as written; only shown. */
  unit: string;
  unitPriceMinor: number | null;
  confidence: { name: ReadConfidence; quantity: ReadConfidence; price: ReadConfidence };
  source: 'scan' | 'manual';
  /** The line as the bill has it, to compare with. */
  billText: string;
  /** The amount the bill prints for the whole line, if it does. */
  billAmountMinor: number | null;
  /** A number of this line was written over or changed by hand on the bill. */
  corrected: boolean;
  /** The user has looked at it: nothing left to verify. */
  checked: boolean;
  /** In this calculation's Deleted Items since. */
  deletedAt: Date | null;
}

export interface ICalculation extends Document {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  title: string;
  /** Who bought: needed to save the list. Empty: not given yet. */
  buyerName: string;
  /** Who sold, if given: most often the owner's own shop, so a new bill starts with the last one. */
  sellerName: string;
  status: CalculationStatus;
  /** What to go back to when it leaves the archive. */
  archivedFrom: 'draft' | 'needs_review' | 'completed' | null;
  currency: Currency;
  items: Types.DocumentArray<ICalculationItem>;
  discountMinor: number;
  extraChargesMinor: number;
  /** The total printed on the bill, to compare with. Null: none, or not readable. */
  receiptTotalMinor: number | null;
  subtotalMinor: number;
  grandTotalMinor: number;
  itemCount: number;
  file: { storageKey: string; storageProvider: string; mimeType: string; size: number } | null;
  /**
   * What the photo was read as, by the photo's hash: the same photo always gives the same result.
   * Not loaded unless asked for.
   */
  reading?: { hash: string; version: number; bill: unknown } | null;
  processing: { step: ProcessingStep; attempt: string; startedAt: Date; error: ProcessingError | null } | null;
  /** In the owner's Trash since. Only the owner takes it out or deletes it for good: nothing does so by itself. */
  trashedAt: Date | null;
  /**
   * When the owner last changed what is in it (not: saved, archived, deleted, or read by the AI).
   * Null: never. Undefined: from before this was recorded.
   */
  editedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const confidence = { type: String, enum: READ_CONFIDENCES, default: 'high' };
const wholeNumber = { validator: (n: number | null) => n === null || (Number.isSafeInteger(n) && n >= 0), message: 'Amounts are stored as whole numbers' };

const itemSchema = new Schema<ICalculationItem>({
  name: { type: String, default: '', trim: true, maxlength: 120 },
  quantityMilli: { type: Number, default: null, validate: wholeNumber },
  unit: { type: String, default: '', trim: true, maxlength: 12 },
  unitPriceMinor: { type: Number, default: null, validate: wholeNumber },
  confidence: { type: new Schema({ name: confidence, quantity: confidence, price: confidence }, { _id: false }), default: () => ({}) },
  source: { type: String, enum: ['scan', 'manual'], default: 'manual' },
  billText: { type: String, default: '', maxlength: 200 },
  billAmountMinor: { type: Number, default: null, validate: wholeNumber },
  corrected: { type: Boolean, default: false },
  checked: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null },
});

const calculationSchema = new Schema<ICalculation>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    buyerName: { type: String, default: '', trim: true, maxlength: 80 },
    sellerName: { type: String, default: '', trim: true, maxlength: 80 },
    status: { type: String, enum: CALCULATION_STATUSES, default: 'draft' },
    archivedFrom: { type: String, enum: ['draft', 'needs_review', 'completed', null], default: null },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    items: { type: [itemSchema], default: [] },
    discountMinor: { type: Number, default: 0, validate: wholeNumber },
    extraChargesMinor: { type: Number, default: 0, validate: wholeNumber },
    receiptTotalMinor: { type: Number, default: null, validate: wholeNumber },
    subtotalMinor: { type: Number, default: 0 },
    grandTotalMinor: { type: Number, default: 0 },
    itemCount: { type: Number, default: 0 },
    file: {
      type: new Schema({ storageKey: { type: String, required: true }, storageProvider: { type: String, required: true }, mimeType: { type: String, required: true }, size: { type: Number, required: true } }, { _id: false }),
      default: null,
    },
    reading: { type: new Schema({ hash: String, version: Number, bill: Schema.Types.Mixed }, { _id: false }), default: undefined, select: false },
    processing: {
      type: new Schema({ step: { type: String, enum: PROCESSING_STEPS, required: true }, attempt: { type: String, required: true }, startedAt: { type: Date, required: true }, error: { type: String, default: null } }, { _id: false }),
      default: null,
    },
    trashedAt: { type: Date, default: null },
    editedAt: { type: Date },
  },
  // Two edits at once never overwrite each other: the second is applied again on top of the first.
  { timestamps: true, optimisticConcurrency: true },
);

type ItemValues = Pick<ICalculationItem, 'name' | 'quantityMilli' | 'unitPriceMinor' | 'confidence' | 'billAmountMinor' | 'checked'>;

/**
 * An item's total: quantity × price, or the amount its line has on the bill when one of those isn't
 * known, so nothing the bill clearly charges is left out of the sum. Null when neither is there.
 */
export function itemTotal(item: Pick<ItemValues, 'quantityMilli' | 'unitPriceMinor' | 'billAmountMinor'>): number | null {
  return item.quantityMilli === null || item.unitPriceMinor === null ? (item.billAmountMinor ?? null) : lineTotal(item.quantityMilli, item.unitPriceMinor);
}

/** What to compare with the bill. Numbers must be certain; a name only has to be recognisable. */
export function unclearFields(item: Pick<ItemValues, 'confidence' | 'checked'>): Array<'name' | 'quantity' | 'price'> {
  if (item.checked) return [];
  const { name, quantity, price } = item.confidence;
  return [...(name === 'low' || name === 'unreadable' ? ['name' as const] : []), ...(quantity !== 'high' ? ['quantity' as const] : []), ...(price !== 'high' ? ['price' as const] : [])];
}

/** missing: something has to be entered. check: read, but not surely, or its line doesn't add up. ok: nothing to do. */
export function itemState(item: ItemValues): 'ok' | 'check' | 'missing' {
  const total = itemTotal(item);
  if (!item.name || total === null) return 'missing';
  if (item.checked) return 'ok';
  return unclearFields(item).length > 0 || (item.billAmountMinor !== null && item.billAmountMinor !== total) ? 'check' : 'ok';
}

export const liveItems = (calc: Pick<ICalculation, 'items'>) => calc.items.filter((i) => !i.deletedAt);

/** The totals of what is known so far: an item with no amount at all adds nothing (and is reported as missing). */
export function calculationTotals(calc: Pick<ICalculation, 'items' | 'discountMinor' | 'extraChargesMinor'>) {
  const lines = liveItems(calc).map(itemTotal).filter((t): t is number => t !== null);
  return totalsOf(lines, calc.discountMinor, calc.extraChargesMinor);
}

calculationSchema.pre('save', function () {
  const { subtotalMinor, grandTotalMinor } = calculationTotals(this);
  this.subtotalMinor = subtotalMinor;
  this.grandTotalMinor = grandTotalMinor;
  this.itemCount = liveItems(this).length;
});

calculationSchema.index({ ownerId: 1, trashedAt: 1, createdAt: -1 });

export const Calculation = model<ICalculation>('Calculation', calculationSchema);
