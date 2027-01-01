import { z } from 'zod';
import { CURRENCIES } from '../models/Calculation';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');
/** Quantities and amounts arrive as typed; the service reads them exactly and answers in plain words. */
const figure = z.union([z.string().trim().max(30), z.number()]).transform(String);
const tz = z.string().max(60).optional();
const title = z.string().trim().max(100);

export const calculationIdParamSchema = z.object({ id: objectId });
export const calculationItemParamSchema = z.object({ id: objectId, itemId: objectId });

export const createCalculationSchema = z.object({ title: title.optional(), tz });
export const updateCalculationSchema = z.object({
  title: title.min(1, 'Please enter a name').optional(),
  currency: z.enum(CURRENCIES).optional(),
  discount: figure.optional(),
  extraCharges: figure.optional(),
  receiptTotal: figure.nullable().optional(),
});

const name = z.string().trim().max(120);
const unit = z.string().trim().max(12);
export const addItemSchema = z.object({ name, quantity: figure, unit: unit.optional(), price: figure });
export const updateItemSchema = addItemSchema.partial();

export const completeCalculationSchema = z.object({ confirm: z.boolean().optional().default(false) });

export const listCalculationsQuerySchema = z.object({
  view: z.enum(['all', 'draft', 'completed', 'archived', 'trash']).optional().default('all'),
  search: z.string().trim().max(100).optional(),
  tz,
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(12),
});
