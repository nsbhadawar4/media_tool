'use client';

import Link from 'next/link';
import { useQueries } from '@tanstack/react-query';
import { ArrowRight, ListChecks, ReceiptText } from 'lucide-react';
import { CALCULATIONS_KEY, calculationsApi } from '@/lib/api/calculations';
import { BILLS_PATH, SAVED_PATH } from '@/lib/calculations/paths';

const PLACES = [
  { href: BILLS_PATH, view: 'all', title: 'Uploaded Bills', text: 'All your bills are here', icon: ReceiptText },
  { href: SAVED_PATH, view: 'completed', title: 'Saved Lists', text: 'Lists you saved are here', icon: ListChecks },
] as const;

/** Where bills go after the upload, with how many are there. */
export function BillPlaces() {
  const counts = useQueries({
    queries: PLACES.map(({ view }) => ({
      queryKey: [...CALCULATIONS_KEY, 'list', 'count', view],
      queryFn: async ({ signal }: { signal: AbortSignal }) => (await calculationsApi.list({ view, limit: 1 }, signal)).meta?.total ?? 0,
    })),
  });
  return (
    <section aria-labelledby="bill-places">
      <h2 id="bill-places" className="brand-title text-xl text-foreground">
        Where are my bills?
      </h2>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2">
        {PLACES.map(({ href, title, text, icon: Icon }, i) => (
          <li key={href}>
            <Link href={href} className="flex min-h-20 items-center gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent! focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
              <span className="icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border">
                <Icon aria-hidden className="h-6 w-6" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-foreground">
                  {title}
                  {counts[i].data !== undefined && ` (${counts[i].data})`}
                </span>
                <span className="block text-sm text-muted">{text}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-accent-2">
                Open
                <ArrowRight aria-hidden className="h-4 w-4" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
