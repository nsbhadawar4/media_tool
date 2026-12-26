import type { KnowledgeTimelineEntry } from '@/lib/api/knowledge';

/** How the Knowledge Hub shows when something happened. A pure module, unit-tested. */

interface When {
  eventDate: string | null;
  endDate: string | null;
  eventDateLabel: string;
}

/** "06 August 1945". Dates are calendar days kept at UTC midnight, so they read the same everywhere. */
export function formatDay(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

const isRange = (a: Pick<When, 'eventDate' | 'endDate'>) => Boolean(a.eventDate && a.endDate && a.eventDate.slice(0, 10) !== a.endDate.slice(0, 10));

/** "01 September 1939 — 02 September 1945", "06 August 1945", a date in words ("c. 300 BCE"), or nothing. */
export function eventWhen(a: When): string {
  if (isRange(a)) return `${formatDay(a.eventDate)} — ${formatDay(a.endDate)}`;
  return a.eventDateLabel || formatDay(a.eventDate);
}

/**
 * The steps of an article's timeline: the ones its author wrote, or — when it has a start and an end
 * date but no steps — simply when it began and ended. Nothing for a single day.
 */
export function timelineOf(a: When & { timeline: KnowledgeTimelineEntry[] }): KnowledgeTimelineEntry[] {
  const own = a.timeline.filter((t) => t.date.trim() || t.title.trim() || t.description.trim());
  if (own.length) return own;
  if (!isRange(a)) return [];
  return [
    { date: formatDay(a.eventDate), title: 'It begins', description: '' },
    { date: formatDay(a.endDate), title: 'It ends', description: '' },
  ];
}
