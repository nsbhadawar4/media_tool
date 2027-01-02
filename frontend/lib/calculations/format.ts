import type { CalculationItem, CalculationPeriod, CalculationStatus } from '@/lib/api/calculations';

/** 47500 → "₹475", 12050 → "₹120.50". */
export function formatMoney(minor: number, currency: string): string {
  const digits = minor % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 100);
}

/** 12050 → "120.50", for an input. */
export function moneyInput(minor: number): string {
  const paise = minor % 100;
  return `${Math.floor(minor / 100)}${paise ? `.${String(paise).padStart(2, '0')}` : ''}`;
}

/** "Today", "Yesterday" or "12 Dec 2026". */
export function dayLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ago = Math.round((day(now) - day(date)) / 86_400_000);
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

const show = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', options).format(new Date(iso));
/** "3:05 pm" */
const clock = (iso: string) => show(iso, { hour: 'numeric', minute: '2-digit', hour12: true });
/** "Sat, 2 Jan 2027" */
export const fullDate = (iso: string) => `${show(iso, { weekday: 'short' })}, ${show(iso, { day: 'numeric', month: 'short', year: 'numeric' })}`;
/** "Sat, 2 Jan 2027, 3:05 pm" */
export const fullDateTime = (iso: string) => `${fullDate(iso)}, ${clock(iso)}`;
/** "Today, 3:05 pm" */
export const recentDateTime = (iso: string, now = new Date()) => `${dayLabel(iso, now)}, ${clock(iso)}`;

/** How far back the bill lists go; the server works out the dates. */
export const PERIODS: ReadonlyArray<{ value: CalculationPeriod; label: string }> = [
  { value: 'all', label: 'All time' },
  { value: 'week', label: 'Last 1 week' },
  { value: '1m', label: 'Last 1 month' },
  { value: '2m', label: 'Last 2 months' },
  { value: '6m', label: 'Last 6 months' },
  { value: '1y', label: 'Last 1 year' },
];

export const itemsLabel = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;

export const STATUS: Record<CalculationStatus, { label: string; variant: 'default' | 'success' | 'warning' | 'accent' }> = {
  draft: { label: 'Not finished', variant: 'default' },
  processing: { label: 'Reading…', variant: 'accent' },
  needs_review: { label: 'Please check', variant: 'warning' },
  completed: { label: 'Saved', variant: 'success' },
  archived: { label: 'Archived', variant: 'default' },
};

/** What to do about an item, in plain words; empty when there is nothing to do. */
export function itemAdvice(item: CalculationItem, currency: string): string {
  const gone = [!item.name && 'name', item.quantity === null && 'quantity', item.unitPriceMinor === null && 'price'].filter((f): f is 'name' | 'quantity' | 'price' => Boolean(f));
  const join = (fields: string[]) => (fields.length > 1 ? `${fields.slice(0, -1).join(', ')} and ${fields.at(-1)}` : fields[0]!);
  const amount = item.billAmountMinor === null ? '' : formatMoney(item.billAmountMinor, currency);
  if (item.state === 'ok') return '';
  // Its amount is on the bill, so it is in the total even without the rest.
  if (gone.length) return `We couldn’t read the ${join(gone)}.${item.totalMinor !== null && item.name ? ` The ${amount} on the bill is counted.` : ' Please fill it in.'}`;
  if (item.billAmountMinor !== null && item.billAmountMinor !== item.totalMinor) return `The bill shows ${amount} for this line. Please check the quantity and price.`;
  if (item.corrected) return 'A number here was changed by hand on the bill. Please check it.';
  return `Please check the ${join(item.unclear.length ? item.unclear : ['price'])}.`;
}
