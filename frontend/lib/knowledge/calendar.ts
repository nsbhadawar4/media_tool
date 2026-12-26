/**
 * Calendar days as "YYYY-MM-DD" text, for the date picker. Any year from 1 to 9999 works — an article may
 * be about 1945, 1526 or 326 — and no time zone can shift a day. A pure module, unit-tested.
 */
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MAX_YEAR = 9999;

const pad = (n: number, length: number) => String(n).padStart(length, '0');

/** A UTC date for a day; set by parts because Date.UTC() reads the years 0–99 as 19xx. */
function utc(year: number, month: number, day: number): Date {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  return d;
}

export const toDay = (year: number, month: number, day: number) => `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;

export function partsOf(day: string): { year: number; month: number; day: number } {
  const [y, m, d] = day.split('-').map(Number);
  return { year: y, month: m, day: d };
}

/** A real calendar day in the stored form (not 1945-02-30). */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const p = partsOf(value);
  return p.year >= 1 && p.month >= 1 && p.month <= 12 && p.day >= 1 && p.day <= daysInMonth(p.year, p.month);
}

export const daysInMonth = (year: number, month: number) => utc(year, month + 1, 0).getUTCDate();

/** "1945-08-06" → "06/08/1945"; anything else is shown as it was typed. */
export function displayDay(value: string): string {
  if (!isDay(value)) return value;
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

/** What was typed, day first: "06/08/1945", "6-8-1945", "06081945". Null when it isn't a full, real date. */
export function parseDay(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})[/.\- ]+(\d{1,2})[/.\- ]+(\d{4})$/) ?? text.trim().match(/^(\d{2})(\d{2})(\d{4})$/);
  if (!m) return null;
  const day = toDay(Number(m[3]), Number(m[2]), Number(m[1]));
  return isDay(day) ? day : null;
}

/** Adds the slashes while digits are typed: "06" → "06/", "06/08" → "06/08/". Never while deleting. */
export function withSlashes(before: string, after: string): string {
  if (after.length <= before.length) return after;
  const text = after.replace(/\/{2,}/g, '/');
  return /^(\d{2}|\d{2}\/\d{2})$/.test(text) ? `${text}/` : text;
}

export function addDays(day: string, n: number): string {
  const p = partsOf(day);
  const d = utc(p.year, p.month, p.day + n);
  const year = d.getUTCFullYear();
  return year < 1 || year > MAX_YEAR ? day : toDay(year, d.getUTCMonth() + 1, d.getUTCDate());
}

/** The same day n months on, or that month's last day (31 Jan + 1 → 28 Feb). */
export function addMonths(day: string, n: number): string {
  const p = partsOf(day);
  const index = p.year * 12 + (p.month - 1) + n;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  if (year < 1 || year > MAX_YEAR) return day;
  return toDay(year, month, Math.min(p.day, daysInMonth(year, month)));
}

/** A month as weeks from Sunday to Saturday; null where a cell belongs to another month. */
export function weeksOf(year: number, month: number): Array<Array<string | null>> {
  const cells: Array<string | null> = Array.from({ length: utc(year, month, 1).getUTCDay() }, () => null);
  for (let d = 1; d <= daysInMonth(year, month); d++) cells.push(toDay(year, month, d));
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** Today where the admin is. */
export function today(): string {
  const d = new Date();
  return toDay(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** "Monday, 6 August 1945", for screen readers. */
export function spokenDay(day: string): string {
  const p = partsOf(day);
  return utc(p.year, p.month, p.day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
