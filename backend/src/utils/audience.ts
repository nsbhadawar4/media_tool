/**
 * Age and what it opens. The age itself stays on the server; clients only ever learn the audience.
 */
export const MIN_AGE = 1;
export const MAX_AGE = 120;
export const ADULT_AGE = 18;

/** Which experience an account gets: under 18, or 18 and over. */
export type Audience = 'minor' | 'adult';

/** Who a page is for. `admin` is for completeness: administrators open every page anyway. */
export const PAGE_AUDIENCES = ['all', 'adult', 'minor', 'admin'] as const;
export type PageAudience = (typeof PAGE_AUDIENCES)[number];

export interface AgeFields {
  age?: number | null;
  ageRecordedAt?: Date | null;
}

/** Full years between two dates. */
function yearsBetween(from: Date, to: Date): number {
  const years = to.getUTCFullYear() - from.getUTCFullYear();
  const beforeAnniversary = to.getUTCMonth() < from.getUTCMonth() || (to.getUTCMonth() === from.getUTCMonth() && to.getUTCDate() < from.getUTCDate());
  return Math.max(0, beforeAnniversary ? years - 1 : years);
}

/**
 * The audience of an account, always worked out from its stored age. Someone who said 17 a full year ago
 * is at least 18 now, so they move up by themselves; the count is a lower bound, never early.
 * Null when no age is stored (accounts from before ages were asked for, new Google accounts).
 */
export function audienceOf(user: AgeFields, now = new Date()): Audience | null {
  if (typeof user.age !== 'number') return null;
  const age = user.age + (user.ageRecordedAt ? yearsBetween(user.ageRecordedAt, now) : 0);
  return age >= ADULT_AGE ? 'adult' : 'minor';
}

/** Whether a page is for this signed-in audience. An unknown age opens only what is for everyone. */
export function allowsAudience(page: PageAudience, audience: Audience | null): boolean {
  return page === 'all' || page === audience;
}
