/** The "last week / 1 month / 2 months…" filter of the bill lists. */
export const LIST_PERIODS = ['all', 'week', '1m', '2m', '6m', '1y'] as const;
export type ListPeriod = (typeof LIST_PERIODS)[number];

const MONTHS_BACK: Partial<Record<ListPeriod, number>> = { '1m': 1, '2m': 2, '6m': 6, '1y': 12 };

/** The wall clock of a time zone at a moment, as if it were UTC. */
function wallClock(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
}

/**
 * The first moment of a period: midnight, in the user's own time zone, 7 days or so many calendar
 * months before today. 31 March less a month is the last day of February. Null: no limit.
 */
export function periodStart(period: ListPeriod, timeZone: string, now = new Date()): Date | null {
  if (period === 'all') return null;
  const today = new Date(wallClock(now.getTime(), timeZone));
  const [year, month, day] = [today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()];
  const back = MONTHS_BACK[period];
  const midnight = back === undefined ? Date.UTC(year, month, day - 7) : Date.UTC(year, month - back, Math.min(day, new Date(Date.UTC(year, month - back + 1, 0)).getUTCDate()));
  // The zone's distance from UTC on that day, asked twice as the clocks may change in between.
  let at = midnight - (wallClock(midnight, timeZone) - midnight);
  at = midnight - (wallClock(at, timeZone) - at);
  return new Date(at);
}
