/**
 * Smart Calculation's arithmetic. The AI only copies what a bill says; every total is worked out here.
 *
 * Nothing is ever a floating-point amount: money is a whole number of the currency's smallest unit
 * (₹120.50 → 12050 paise) and a quantity a whole number of thousandths (1.5 → 1500). The limits keep
 * every sum inside the whole numbers JavaScript holds exactly. A pure module.
 */
/** ₹10,00,000.00 for one unit. */
export const MAX_PRICE_MINOR = 100_000_000;
export const MAX_QUANTITY_MILLI = 100_000_000;
export const MAX_ITEMS = 300;
/** A discount, extra charge or bill total: ₹100,00,00,000.00. */
export const MAX_TOTAL_MINOR = 100_000_000_000;

const DEVANAGARI_ZERO = 0x0966;
const asciiDigits = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - DEVANAGARI_ZERO));

/** "1,24,500.50" → "124500.50". Null when a comma isn't a thousands separator ("12,50"), rather than guess. */
function plainDecimal(text: string): string | null {
  const s = text.includes(',') ? (/^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(text) ? text.replace(/,/g, '') : null) : text;
  return s !== null && /^(\d+(\.\d*)?|\.\d+)$/.test(s) ? s : null;
}

/** A decimal as a whole number of 1/10^places, or null if it isn't one exactly. */
function scaled(decimal: string, places: number): number | null {
  const [whole = '', fraction = ''] = decimal.split('.');
  const digits = fraction.replace(/0+$/, '');
  if (digits.length > places || whole.replace(/^0+/, '').length > 12) return null;
  return Number(`${whole || '0'}${digits.padEnd(places, '0')}`);
}

/** An amount as typed or printed ("₹ 1,245.50", "Rs. 60/-") in the smallest unit; null if it isn't a valid one. */
export function parseMoney(input: string | number, max = MAX_TOTAL_MINOR): number | null {
  const text = asciiDigits(String(input))
    .trim()
    .replace(/^(₹|rs\.?|inr|\$|€|£|aed|sar|usd|eur|gbp)\s*/i, '')
    .replace(/\s*(\/[-=]?|₹|rs\.?|inr|€)$/i, '');
  const decimal = plainDecimal(text);
  const minor = decimal === null ? null : scaled(decimal, 2);
  return minor !== null && minor <= max ? minor : null;
}

const FRACTIONS: Record<string, string> = { '½': '.5', '¼': '.25', '¾': '.75' };

/** A quantity ("2", "1.5", "½", "1/2") in thousandths; null unless it is a number above zero. */
export function parseQuantity(input: string | number): number | null {
  const text = asciiDigits(String(input)).trim();
  let decimal: string | null;
  const glyph = /^(\d*)\s*([½¼¾])$/.exec(text);
  const ratio = /^(?:(\d+)\s+)?([13])\/([24])$/.exec(text);
  if (glyph) decimal = `${glyph[1] || '0'}${FRACTIONS[glyph[2]!]}`;
  else if (ratio) decimal = `${ratio[1] ?? '0'}.${String((Number(ratio[2]) * 1000) / Number(ratio[3])).padStart(3, '0')}`;
  else decimal = plainDecimal(text);
  if (ratio && Number(ratio[2]) >= Number(ratio[3])) return null;
  const milli = decimal === null ? null : scaled(decimal, 3);
  return milli !== null && milli > 0 && milli <= MAX_QUANTITY_MILLI ? milli : null;
}

/** 1500 → "1.5" */
export function quantityText(milli: number): string {
  const fraction = String(milli % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${Math.floor(milli / 1000)}${fraction ? `.${fraction}` : ''}`;
}

// BigInt() rather than 1000n: the frontend build also compiles this file, for an older target.
const THOUSAND = BigInt(1000);
const HALF = BigInt(500);
const NONE = BigInt(0);

/** Quantity × unit price, to the nearest smallest unit (half rounds up). */
export function lineTotal(quantityMilli: number, unitPriceMinor: number): number {
  return Number((BigInt(quantityMilli) * BigInt(unitPriceMinor) + HALF) / THOUSAND);
}

/** The unit price behind a line's amount, only when it is exact: 3 for ₹100 has none. */
export function unitPriceFromAmount(amountMinor: number, quantityMilli: number): number | null {
  const scaledAmount = BigInt(amountMinor) * THOUSAND;
  const quantity = BigInt(quantityMilli);
  if (scaledAmount % quantity !== NONE) return null;
  const price = Number(scaledAmount / quantity);
  return price <= MAX_PRICE_MINOR ? price : null;
}

export interface Totals {
  subtotalMinor: number;
  /** Never below zero; `discountTooBig` says when it would have been. */
  grandTotalMinor: number;
  discountTooBig: boolean;
}

export function totalsOf(lines: readonly number[], discountMinor: number, extraChargesMinor: number): Totals {
  const subtotalMinor = lines.reduce((sum, line) => sum + line, 0);
  const total = subtotalMinor + extraChargesMinor - discountMinor;
  return { subtotalMinor, grandTotalMinor: Math.max(0, total), discountTooBig: total < 0 };
}
