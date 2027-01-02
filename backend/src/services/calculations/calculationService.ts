import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import mongoose, { Types, type QueryFilter } from 'mongoose';
import sharp from 'sharp';
import { env } from '../../config/env';
import { Calculation, calculationTotals, itemState, itemTotal, liveItems, unclearFields, type CalculationStatus, type Currency, type ICalculation, type ICalculationItem } from '../../models/Calculation';
import { AppError } from '../../utils/AppError';
import { logger } from '../../utils/logger';
import { runAfterResponse } from '../backgroundTasks';
import { validateUploadedFile } from '../fileValidationService';
import { getStorageProvider, getStorageProviderFor, storageFailure, type StorageService } from '../storage';
import type { AiFile } from '../curriculum/providers';
import { BillReadError, READING_VERSION, readBill, type ReadBill } from './extract';
import { MAX_ITEMS, MAX_PRICE_MINOR, parseMoney, parseQuantity, quantityText, unitPriceFromAmount } from './money';
import { periodStart, type ListPeriod } from './period';

/**
 * Smart Calculation's rules. Every function takes the owner from the session and looks documents up by
 * id *and* owner, so someone else's calculation simply doesn't exist here.
 */

const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
/** A reading that hasn't finished by now never will (its process was stopped). */
const STALE_AFTER_MS = 2 * 60_000;

const notFound = () => AppError.notFound('We couldn’t find this bill.');
const invalid = (message: string, code: string) => AppError.badRequest(message, undefined, code);

// --------------------------------------------------------------------------------- what a browser gets

export function serializeItem(item: ICalculationItem) {
  const total = itemTotal(item);
  return {
    id: item._id.toString(),
    name: item.name,
    quantity: item.quantityMilli === null ? null : quantityText(item.quantityMilli),
    unit: item.unit,
    unitPriceMinor: item.unitPriceMinor,
    totalMinor: total,
    state: itemState(item),
    /** Which fields to look at, while they haven't been. */
    unclear: unclearFields(item),
    corrected: item.corrected,
    checked: item.checked,
    source: item.source,
    billText: item.billText,
    billAmountMinor: item.billAmountMinor,
    deletedAt: item.deletedAt,
  };
}

/**
 * Before edits were recorded, the last change of any kind is the closest there is. For a deleted bill
 * that would be its deletion, which is no edit.
 */
const lastEdited = (calc: Pick<ICalculation, 'editedAt' | 'trashedAt' | 'updatedAt'>): Date | null => (calc.editedAt !== undefined ? calc.editedAt : calc.trashedAt ? null : calc.updatedAt);

const isProcessing = (calc: Pick<ICalculation, 'status'>) => calc.status === 'processing';

export function serializeCalculation(calc: ICalculation) {
  const items = liveItems(calc).map(serializeItem);
  const totals = calculationTotals(calc);
  const missing = items.filter((i) => i.state === 'missing').length;
  const receipt = calc.receiptTotalMinor;
  return {
    ...serializeSummary(calc),
    items,
    deletedItems: calc.items.filter((i) => i.deletedAt).map(serializeItem),
    discountMinor: calc.discountMinor,
    extraChargesMinor: calc.extraChargesMinor,
    receiptTotalMinor: receipt,
    // No figures while the bill is still being read.
    totals: isProcessing(calc)
      ? null
      : {
          ...totals,
          missing,
          toCheck: items.filter((i) => i.state === 'check').length,
          /** How it compares with the bill's own total; that can't be said while items are missing. */
          receipt: receipt === null ? null : missing > 0 ? 'incomplete' : receipt === totals.grandTotalMinor ? 'match' : 'mismatch',
        },
    processing: calc.processing && { step: calc.processing.step, error: calc.processing.error },
  };
}

export function serializeSummary(calc: Pick<ICalculation, '_id' | 'title' | 'buyerName' | 'sellerName' | 'status' | 'currency' | 'itemCount' | 'grandTotalMinor' | 'file' | 'trashedAt' | 'editedAt' | 'createdAt' | 'updatedAt'>) {
  return {
    id: calc._id.toString(),
    title: calc.title,
    buyerName: calc.buyerName,
    sellerName: calc.sellerName,
    status: calc.status,
    currency: calc.currency,
    itemCount: calc.itemCount,
    grandTotalMinor: isProcessing(calc) ? null : calc.grandTotalMinor,
    file: calc.file && {
      kind: calc.file.mimeType === 'application/pdf' ? 'pdf' : 'image',
      // Tells one photo from the next without giving away where it is kept.
      version: crypto.createHash('sha256').update(calc.file.storageKey).digest('hex').slice(0, 12),
    },
    trashedAt: calc.trashedAt,
    createdAt: calc.createdAt,
    editedAt: lastEdited(calc),
    updatedAt: calc.updatedAt,
  };
}

// --------------------------------------------------------------------------------- reading and changing

async function find(ownerId: string, id: string): Promise<ICalculation> {
  const calc = await Calculation.findOne({ _id: id, ownerId });
  if (!calc) throw notFound();
  return calc;
}

/** Applies a change to the newest version, again if someone (another tab, the bill reader) saved in between. */
async function change(ownerId: string, id: string, apply: (calc: ICalculation) => void): Promise<ICalculation> {
  for (let attempt = 1; ; attempt++) {
    const calc = await find(ownerId, id);
    // Settled before this change moves updatedAt, so that deleting or archiving never looks like an edit.
    calc.editedAt = lastEdited(calc);
    apply(calc);
    try {
      return await calc.save();
    } catch (err) {
      if (!(err instanceof mongoose.Error.VersionError) || attempt >= 5) throw err;
    }
  }
}

/** A change to what is in a calculation: not while it is being read, archived or in Trash. */
function edit(ownerId: string, id: string, apply: (calc: ICalculation) => void): Promise<ICalculation> {
  return change(ownerId, id, (calc) => {
    assertEditable(calc);
    apply(calc);
    // A saved calculation stays saved while nothing is missing from it.
    if (calc.status === 'completed' && !isComplete(calc)) calc.status = 'needs_review';
  });
}

/** The same, for a change to its contents by the user: this is what "Last edited" tells. */
const editContent = (ownerId: string, id: string, apply: (calc: ICalculation) => void): Promise<ICalculation> =>
  edit(ownerId, id, (calc) => {
    apply(calc);
    calc.editedAt = new Date();
  });

function assertEditable(calc: ICalculation): void {
  if (calc.trashedAt) throw AppError.conflict('This bill is deleted. Bring it back first.');
  if (calc.status === 'archived') throw AppError.conflict('This bill is in the archive. Move it out of the archive first.');
  if (isProcessing(calc)) throw AppError.conflict('Please wait, your bill is still being read.');
}

const isComplete = (calc: ICalculation) => {
  const items = liveItems(calc);
  return items.length > 0 && items.every((i) => itemState(i) !== 'missing') && !calculationTotals(calc).discountTooBig;
};

export async function getCalculation(ownerId: string, id: string): Promise<ICalculation> {
  const calc = await find(ownerId, id);
  if (!isProcessing(calc) || !calc.processing || Date.now() - calc.processing.startedAt.getTime() < STALE_AFTER_MS) return calc;
  const attempt = calc.processing.attempt;
  return change(ownerId, id, (c) => {
    if (isProcessing(c) && c.processing?.attempt === attempt) finishWithError(c, 'failed');
  });
}

const validTimeZone = (tz: string | undefined) => {
  try {
    return tz && new Intl.DateTimeFormat('en', { timeZone: tz }) ? tz : DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
};

/** "Bill - 01 Jan 2027", in the user's own day. */
function defaultTitle(tz: string | undefined, now = new Date()): string {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: validTimeZone(tz), ...options }).format(now);
  return `Bill - ${part({ day: '2-digit' })} ${part({ month: 'short' })} ${part({ year: 'numeric' })}`;
}

/** The seller on this user's newest bill that has one: a shopkeeper types the shop's name once. */
async function lastSeller(ownerId: string): Promise<string> {
  const last = await Calculation.findOne({ ownerId, trashedAt: null, sellerName: { $nin: ['', null] } }, { sellerName: 1 }).sort({ createdAt: -1, _id: -1 }).lean();
  return last?.sellerName ?? '';
}

export async function createCalculation(ownerId: string, input: { title?: string; tz?: string }): Promise<ICalculation> {
  return Calculation.create({ ownerId, sellerName: await lastSeller(ownerId), title: input.title || defaultTitle(input.tz), editedAt: null });
}

export interface DetailsInput {
  title?: string;
  buyerName?: string;
  sellerName?: string;
  currency?: Currency;
  discount?: string;
  extraCharges?: string;
  receiptTotal?: string | null;
}

const money = (value: string) => {
  const minor = parseMoney(value === '' ? '0' : value);
  if (minor === null) throw invalid('Please enter a valid amount.', 'INVALID_PRICE');
  return minor;
};

const buyerMissing = () => invalid('Please enter the buyer’s name.', 'BUYER_REQUIRED');

export function updateDetails(ownerId: string, id: string, input: DetailsInput): Promise<ICalculation> {
  return editContent(ownerId, id, (calc) => {
    if (input.title !== undefined) calc.title = input.title;
    if (input.buyerName !== undefined) {
      // A saved list keeps having one.
      if (!input.buyerName && calc.buyerName && calc.status === 'completed') throw buyerMissing();
      calc.buyerName = input.buyerName;
    }
    if (input.sellerName !== undefined) calc.sellerName = input.sellerName;
    if (input.currency !== undefined) calc.currency = input.currency;
    if (input.discount !== undefined) calc.discountMinor = money(input.discount);
    if (input.extraCharges !== undefined) calc.extraChargesMinor = money(input.extraCharges);
    if (input.receiptTotal !== undefined) calc.receiptTotalMinor = input.receiptTotal === null || input.receiptTotal === '' ? null : money(input.receiptTotal);
    if (calculationTotals(calc).discountTooBig && input.discount !== undefined) throw invalid('The discount can’t be more than the total.', 'DISCOUNT_TOO_BIG');
  });
}

// --------------------------------------------------------------------------------- items

export interface ItemInput {
  name?: string;
  quantity?: string;
  unit?: string;
  price?: string;
}

function applyItem(item: ICalculationItem, input: ItemInput): void {
  if (input.name !== undefined) {
    if (!input.name) throw invalid('Please enter the item name.', 'INVALID_NAME');
    item.name = input.name;
    item.confidence.name = 'high';
  }
  if (input.quantity !== undefined) {
    const quantity = parseQuantity(input.quantity);
    if (quantity === null) throw invalid('Please enter a valid quantity.', 'INVALID_QUANTITY');
    item.quantityMilli = quantity;
    item.confidence.quantity = 'high';
  }
  if (input.unit !== undefined) item.unit = input.unit;
  if (input.price !== undefined) {
    const price = parseMoney(input.price, MAX_PRICE_MINOR);
    if (price === null) throw invalid('Please enter a valid amount.', 'INVALID_PRICE');
    item.unitPriceMinor = price;
    item.confidence.price = 'high';
  } else if (item.unitPriceMinor === null && item.billAmountMinor !== null && item.quantityMilli !== null) {
    // The bill gives the line's amount, and the quantity is known now.
    item.unitPriceMinor = unitPriceFromAmount(item.billAmountMinor, item.quantityMilli);
    if (item.unitPriceMinor !== null) item.confidence.price = 'high';
  }
  // Saving an item is the user's word for it, whatever the bill seemed to say.
  item.checked = item.name !== '' && itemTotal(item) !== null;
}

/** With the deleted ones, which are kept until the user deletes them for good. */
const MAX_STORED_ITEMS = MAX_ITEMS * 5;

const findItem = (calc: ICalculation, itemId: string, deleted: boolean) => {
  const item = calc.items.id(itemId);
  if (!item || Boolean(item.deletedAt) !== deleted) throw AppError.notFound('We couldn’t find this item.');
  return item;
};

export function addItem(ownerId: string, id: string, input: Required<Pick<ItemInput, 'name' | 'quantity' | 'price'>> & ItemInput): Promise<ICalculation> {
  return editContent(ownerId, id, (calc) => {
    if (liveItems(calc).length >= MAX_ITEMS || calc.items.length >= MAX_STORED_ITEMS) throw invalid(`A bill can have up to ${MAX_ITEMS} items.`, 'TOO_MANY_ITEMS');
    calc.items.push({ source: 'manual' } as ICalculationItem);
    applyItem(calc.items[calc.items.length - 1]!, input);
  });
}

export const updateItem = (ownerId: string, id: string, itemId: string, input: ItemInput) => editContent(ownerId, id, (calc) => applyItem(findItem(calc, itemId, false), input));

export const deleteItem = (ownerId: string, id: string, itemId: string) =>
  editContent(ownerId, id, (calc) => {
    findItem(calc, itemId, false).deletedAt = new Date();
  });

export const restoreItem = (ownerId: string, id: string, itemId: string) =>
  editContent(ownerId, id, (calc) => {
    findItem(calc, itemId, true).deletedAt = null;
  });

/** Only from Deleted Items, so nothing goes for good in one step. */
export const deleteItemForever = (ownerId: string, id: string, itemId: string) =>
  editContent(ownerId, id, (calc) => {
    calc.items.pull(findItem(calc, itemId, true)._id);
  });

// --------------------------------------------------------------------------------- saving and keeping

/** "Save List": nothing may be missing, the buyer's name included; what is only uncertain needs the user's explicit yes. */
export function completeCalculation(ownerId: string, id: string, confirmed: boolean): Promise<ICalculation> {
  return edit(ownerId, id, (calc) => {
    const items = liveItems(calc);
    if (!items.length) throw invalid('Add at least one item first.', 'NO_ITEMS');
    const missing = items.filter((i) => itemState(i) === 'missing').length;
    if (missing) throw invalid(`${missing === 1 ? '1 item has' : `${missing} items have`} something missing. Please fill it in, or delete the item.`, 'ITEMS_MISSING');
    const { discountTooBig, grandTotalMinor } = calculationTotals(calc);
    if (discountTooBig) throw invalid('The discount can’t be more than the total.', 'DISCOUNT_TOO_BIG');
    if (!calc.buyerName) throw buyerMissing();
    const unsure = items.some((i) => itemState(i) === 'check') || (calc.receiptTotalMinor !== null && calc.receiptTotalMinor !== grandTotalMinor);
    if (unsure && !confirmed) throw new AppError('Some items still need a look, or the total doesn’t match the bill.', 409, undefined, 'NEEDS_CONFIRMATION');
    calc.status = 'completed';
  });
}

/** Works the totals out again from the stored items (they are on every save; this is the explicit way). */
export const recalculate = (ownerId: string, id: string) => edit(ownerId, id, (calc) => calc.markModified('items'));

export const archiveCalculation = (ownerId: string, id: string) =>
  edit(ownerId, id, (calc) => {
    calc.archivedFrom = calc.status as 'draft' | 'needs_review' | 'completed';
    calc.status = 'archived';
  });

export const unarchiveCalculation = (ownerId: string, id: string) =>
  change(ownerId, id, (calc) => {
    if (calc.status !== 'archived' || calc.trashedAt) throw AppError.conflict('This bill is not in the archive.');
    calc.status = calc.archivedFrom ?? 'draft';
    calc.archivedFrom = null;
  });

export const trashCalculation = (ownerId: string, id: string) =>
  change(ownerId, id, (calc) => {
    calc.trashedAt ??= new Date();
  });

export const restoreCalculation = (ownerId: string, id: string) =>
  change(ownerId, id, (calc) => {
    calc.trashedAt = null;
  });

/** Only from Trash. The bill's photo goes first: a record without it can be deleted again, a lost photo can't. */
export async function deleteCalculationForever(ownerId: string, id: string): Promise<void> {
  const calc = await find(ownerId, id);
  if (!calc.trashedAt) throw AppError.conflict('Move this bill to Deleted Bills first.');
  if (calc.file) await removeFile(calc.file);
  await Calculation.deleteOne({ _id: calc._id, ownerId, trashedAt: { $ne: null } });
}

/** A new calculation with the same items. It is another purchase, so the photo and the bill's total stay behind. */
export async function duplicateCalculation(ownerId: string, id: string): Promise<ICalculation> {
  const calc = await find(ownerId, id);
  if (isProcessing(calc)) assertEditable(calc);
  const items = liveItems(calc).map((i) => ({ name: i.name, quantityMilli: i.quantityMilli, unit: i.unit, unitPriceMinor: i.unitPriceMinor, confidence: i.confidence, source: i.source, billText: i.billText, billAmountMinor: i.billAmountMinor, corrected: i.corrected, checked: i.checked }));
  return Calculation.create({
    ownerId,
    title: `${calc.title.slice(0, 93)} (copy)`,
    buyerName: calc.buyerName,
    sellerName: calc.sellerName,
    editedAt: null,
    currency: calc.currency,
    items,
    discountMinor: calc.discountMinor,
    extraChargesMinor: calc.extraChargesMinor,
  });
}

// --------------------------------------------------------------------------------- list and search

export interface ListInput {
  view: 'all' | 'draft' | 'completed' | 'archived' | 'trash';
  period: ListPeriod;
  search?: string;
  tz?: string;
  page: number;
  limit: number;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** What date a search names, if it does: "January", "jan 2027", "1 Jan", "01/01/2027", "2027-01-01", "2027". */
export function searchedDate(text: string): { day?: number; month?: number; year?: number } | null {
  const s = text.trim().toLowerCase();
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  const iso = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(s);
  if (numeric) return { day: +numeric[1]!, month: +numeric[2]!, year: +numeric[3]! };
  if (iso) return { year: +iso[1]!, month: +iso[2]!, ...(iso[3] ? { day: +iso[3] } : {}) };
  if (/^(19|20)\d\d$/.test(s)) return { year: +s };
  const words = /^(?:(\d{1,2})\s+)?([a-z]{3,9})(?:\s+(\d{1,2}))?(?:,?\s+(\d{4}))?$/.exec(s);
  const month = words ? MONTHS.findIndex((m) => m.startsWith(words[2]!)) + 1 : 0;
  if (!words || !month) return null;
  const day = words[1] ?? words[3];
  return { month, ...(day ? { day: +day } : {}), ...(words[4] ? { year: +words[4] } : {}) };
}

export async function listCalculations(ownerId: string, input: ListInput) {
  const filter: QueryFilter<ICalculation> = { ownerId: new Types.ObjectId(ownerId), trashedAt: input.view === 'trash' ? { $ne: null } : null };
  const unfinished: CalculationStatus[] = ['draft', 'processing', 'needs_review'];
  if (input.view === 'all') filter.status = { $ne: 'archived' };
  else if (input.view === 'draft') filter.status = { $in: unfinished };
  else if (input.view !== 'trash') filter.status = input.view;

  const since = periodStart(input.period, validTimeZone(input.tz));
  if (since) filter.createdAt = { $gte: since };

  const text = input.search?.trim();
  if (text) {
    const words = { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const either: QueryFilter<ICalculation>[] = [{ title: words }, { buyerName: words }, { sellerName: words }, { items: { $elemMatch: { name: words, deletedAt: null } } }];
    const date = searchedDate(text);
    if (date) {
      const part = (op: string, value: number) => ({ $eq: [{ [op]: { date: '$createdAt', timezone: validTimeZone(input.tz) } }, value] });
      either.push({ $expr: { $and: [date.day && part('$dayOfMonth', date.day), date.month && part('$month', date.month), date.year && part('$year', date.year)].filter(Boolean) } } as QueryFilter<ICalculation>);
    }
    filter.$or = either;
  }

  const [rows, total] = await Promise.all([
    Calculation.find(filter, { items: 0 }).sort(input.view === 'trash' ? { trashedAt: -1, _id: -1 } : { createdAt: -1, _id: -1 }).skip((input.page - 1) * input.limit).limit(input.limit),
    Calculation.countDocuments(filter),
  ]);
  return { rows: rows.map(serializeSummary), total };
}

/** For administrators: how much it is used and how reading goes. Counts only, nobody's content. */
export async function calculationStats() {
  const week = new Date(Date.now() - 7 * 24 * 60 * 60_000);
  const [total, completed, thisWeek, read, failed] = await Promise.all([
    Calculation.countDocuments({ trashedAt: null }),
    Calculation.countDocuments({ trashedAt: null, status: 'completed' }),
    Calculation.countDocuments({ createdAt: { $gte: week } }),
    Calculation.countDocuments({ 'processing.step': 'done' }),
    Calculation.countDocuments({ 'processing.step': 'failed' }),
  ]);
  return { total, completed, thisWeek, billsRead: read, billsFailed: failed };
}

// --------------------------------------------------------------------------------- the bill itself

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
/** Long side of the kept photo: small writing on a long receipt stays readable. */
const PHOTO_EDGE = 2600;

/** Gives `work` a file holding `data`, and removes it whatever happens. */
async function onDisk<T>(data: Buffer, extension: string, work: (filePath: string) => Promise<T>): Promise<T> {
  const filePath = path.join(env.tmpDir, `bill-${crypto.randomUUID()}${extension}`);
  try {
    await fsp.mkdir(env.tmpDir, { recursive: true });
    await fsp.writeFile(filePath, data);
    return await work(filePath);
  } finally {
    await fsp.unlink(filePath).catch(() => undefined);
  }
}

/** Checks what a file really is, and turns a photo upright, without its location and camera data. */
async function prepareFile(upload: Express.Multer.File): Promise<{ data: Buffer; mimeType: AiFile['mimeType'] }> {
  const validated = await onDisk(upload.buffer, path.extname(upload.originalname).toLowerCase(), (filePath) => validateUploadedFile({ filePath, safeName: upload.originalname, reportedMimeType: upload.mimetype })).catch((err: unknown) => {
    if (err instanceof AppError && err.code === 'EMPTY_FILE') throw invalid('This file is empty. Please choose another one.', 'EMPTY_FILE');
    if (err instanceof AppError && err.statusCode < 500) throw invalid('This file is damaged or is not a real photo. Please choose another one.', err.code ?? 'CORRUPT_FILE');
    throw err;
  });
  if (!ACCEPTED.includes(validated.mimeType)) throw unsupportedBill();
  const original = upload.buffer;
  if (validated.mimeType === 'application/pdf') return { data: original, mimeType: 'application/pdf' };
  const data = await sharp(original).rotate().resize(PHOTO_EDGE, PHOTO_EDGE, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer();
  return { data, mimeType: 'image/jpeg' };
}

export const unsupportedBill = () => invalid('Please upload a JPG, PNG or WebP photo, or a PDF.', 'UNSUPPORTED_FILE');

async function storeFile(ownerId: string, file: { data: Buffer; mimeType: string }): Promise<NonNullable<ICalculation['file']>> {
  const provider = getStorageProvider();
  const extension = file.mimeType === 'application/pdf' ? 'pdf' : 'jpg';
  const name = `${crypto.randomUUID()}.${extension}`;
  try {
    const stored = await onDisk(file.data, `.${extension}`, (sourcePath) => provider.upload({ key: `calculations/${ownerId}/${name}`, sourcePath, contentType: file.mimeType }));
    return { storageKey: stored.key, storageProvider: provider.name, mimeType: file.mimeType, size: file.data.length };
  } catch (err) {
    logger.error('smart calculation: a bill could not be stored', storageFailure('store the file', err));
    throw AppError.unavailable('We couldn’t save your photo. Please try again.');
  }
}

type StoredFile = NonNullable<ICalculation['file']>;
const providerOf = (file: StoredFile) => getStorageProviderFor(file.storageProvider as StorageService['name']);

async function removeFile(file: StoredFile): Promise<void> {
  const provider = providerOf(file);
  if (!provider) throw AppError.unavailable('The photo can’t be deleted right now. Please try again later.');
  await provider.delete(file.storageKey);
}

/** The bill's file, for its owner only; there is no other address for it. */
export async function openFile(ownerId: string, id: string) {
  const calc = await find(ownerId, id);
  const provider = calc.file && providerOf(calc.file);
  if (!calc.file || !provider) throw AppError.notFound('This bill has no photo.');
  const result = await provider.getObjectStream(calc.file.storageKey).catch(() => {
    throw AppError.notFound('The photo of this bill is no longer available.');
  });
  return { stream: result.stream, size: result.totalSize, mimeType: calc.file.mimeType };
}

const newAttempt = () => ({ step: 'received' as const, attempt: crypto.randomUUID(), startedAt: new Date(), error: null });

/** A bill for a new calculation (no id), or a better photo for one that exists. Reading goes on after the response. */
const photoHash = (data: Buffer | string) => crypto.createHash('sha256').update(typeof data === 'string' ? Buffer.from(data, 'base64') : data).digest('hex');

/** What this user's same photo was read as before. */
async function earlierReading(ownerId: string, hash: string): Promise<ReadBill | null> {
  const earlier = await Calculation.findOne({ ownerId, 'reading.hash': hash, 'reading.version': READING_VERSION }).select('+reading').lean();
  return (earlier?.reading?.bill as ReadBill | undefined) ?? null;
}

export async function scanBill(ownerId: string, upload: Express.Multer.File, input: { id?: string; title?: string; tz?: string }): Promise<ICalculation> {
  if (input.id) assertEditable(await find(ownerId, input.id));
  const prepared = await prepareFile(upload);
  if (input.id) {
    // The photo it was already read from: what the user has corrected since stays as it is.
    const same = await Calculation.findOne({ _id: input.id, ownerId, 'reading.hash': photoHash(prepared.data), 'processing.step': 'done' });
    if (same && liveItems(same).some((i) => i.source === 'scan')) return same;
  }
  const file = await storeFile(ownerId, prepared);
  const processing = newAttempt();
  let previous: StoredFile | null = null;
  let calc: ICalculation;
  try {
    if (input.id) {
      calc = await change(ownerId, input.id, (c) => {
        assertEditable(c);
        previous = c.file ? { storageKey: c.file.storageKey, storageProvider: c.file.storageProvider, mimeType: c.file.mimeType, size: c.file.size } : null;
        Object.assign(c, { file, processing, status: 'processing' });
      });
    } else {
      calc = await Calculation.create({ ownerId, sellerName: await lastSeller(ownerId), title: input.title || defaultTitle(input.tz), editedAt: null, file, processing, status: 'processing' });
    }
  } catch (err) {
    await removeFile(file).catch(() => undefined);
    throw err;
  }
  if (previous) await removeFile(previous).catch((err: unknown) => logger.warn('smart calculation: a replaced photo could not be deleted', err));
  startReading(calc, { mimeType: prepared.mimeType, data: prepared.data.toString('base64') }, !input.title && !input.id);
  return calc;
}

/** Reads the photo it already has again ("Try Again"). */
export async function readAgain(ownerId: string, id: string): Promise<ICalculation> {
  const { stream, mimeType } = await openFile(ownerId, id);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const calc = await change(ownerId, id, (c) => {
    assertEditable(c);
    c.set({ processing: newAttempt(), status: 'processing' });
  });
  startReading(calc, { mimeType: mimeType as AiFile['mimeType'], data: Buffer.concat(chunks).toString('base64') }, false);
  return calc;
}

function startReading(calc: ICalculation, file: AiFile, nameIt: boolean): void {
  const ownerId = calc.ownerId.toString();
  const id = calc._id.toString();
  const attempt = calc.processing!.attempt;
  /** Only while this is still the reading in progress. */
  const update = (apply: (c: ICalculation) => void) =>
    change(ownerId, id, (c) => {
      if (isProcessing(c) && c.processing?.attempt === attempt) apply(c);
    }).catch((err: unknown) => {
      // Deleted for good meanwhile: nothing left to report to.
      if (!(err instanceof AppError && err.statusCode === 404)) throw err;
    });

  runAfterResponse(async () => {
    try {
      await update((c) => void (c.processing!.step = 'reading'));
      const hash = photoHash(file.data);
      const bill = (await earlierReading(ownerId, hash)) ?? (await readBill(file));
      await update((c) => void (c.processing!.step = 'checking'));
      await update((c) => {
        applyReading(c, bill, nameIt);
        c.set('reading', { hash, version: READING_VERSION, bill });
      });
    } catch (err) {
      if (!(err instanceof BillReadError)) logger.error('smart calculation: a reading failed', err instanceof Error ? err.name : 'unknown');
      await update((c) => finishWithError(c, err instanceof BillReadError ? err.code : 'failed'));
    }
  });
}

function finishWithError(calc: ICalculation, error: BillReadError['code']): void {
  calc.processing!.step = 'failed';
  calc.processing!.error = error;
  calc.status = calc.items.some((i) => !i.deletedAt) ? 'needs_review' : 'draft';
}

function applyReading(calc: ICalculation, bill: ReadBill, nameIt: boolean): void {
  // A new photo replaces what the last one gave. What the user typed stays, and every item read before
  // waits in Deleted Items: only the user deletes anything for good.
  for (const item of calc.items) if (item.source === 'scan') item.deletedAt ??= new Date();
  const room = Math.max(0, Math.min(MAX_ITEMS - liveItems(calc).length, MAX_STORED_ITEMS - calc.items.length));
  for (const item of bill.items.slice(0, room)) calc.items.push({ ...item, source: 'scan' } as ICalculationItem);
  if (nameIt && bill.title) calc.title = bill.title;
  if (bill.currency) calc.currency = bill.currency;
  calc.discountMinor = bill.discountMinor;
  calc.extraChargesMinor = bill.extraChargesMinor;
  calc.receiptTotalMinor = bill.receiptTotalMinor;
  calc.processing!.step = 'done';
  // Always for the user to look over, however clear it was.
  calc.status = 'needs_review';
}
