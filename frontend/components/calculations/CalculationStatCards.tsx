'use client';

import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/Skeleton';
import { calculationsApi } from '@/lib/api/calculations';

/** For administrators: how much Smart Calculation is used and how well bills are read. Counts only — bills stay private. */
export function CalculationStatCards() {
  const query = useQuery({ queryKey: ['admin', 'calculations', 'stats'], queryFn: async ({ signal }) => (await calculationsApi.stats(signal)).data });
  const s = query.data;
  if (query.isError) return null;
  const figures = [
    ['Calculations', s?.total],
    ['Saved', s?.completed],
    ['New this week', s?.thisWeek],
    ['Bills read', s?.billsRead],
    ['Could not be read', s?.billsFailed],
  ] as const;
  return (
    <section aria-labelledby="calculation-stats" className="space-y-3">
      <h2 id="calculation-stats" className="text-sm font-semibold text-foreground">
        Smart Calculation
      </h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
        {figures.map(([label, value]) => (
          <div key={label} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 max-sm:first:col-span-2">
            <dt className="flex-1 text-[13px] font-medium text-muted">{label}</dt>
            <dd>{value === undefined ? <Skeleton className="h-5 w-6 rounded" /> : <span className="text-lg font-semibold tabular-nums text-foreground">{value}</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
