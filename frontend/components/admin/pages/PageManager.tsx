'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { PanelsTopLeft } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageCard } from './PageCard';
import { PageSections } from './PageSections';
import { PageSelector } from './PageSelector';
import { pageOptions } from './sectionRules';
import { useManagedPages } from './useManagedPages';

/**
 * Admin → Manage Pages: select a page, manage it, manage its sections. The pages come from the app's
 * registry and their state from the database; a section shows when its page and the section itself are
 * both enabled. Both are enforced by the server, not by menus.
 *
 * The selection is in the address (?page=games), so a refresh, a link or Back keeps it.
 */
export function PageManager() {
  const router = useRouter();
  const key = useSearchParams().get('page');
  const { list } = useManagedPages();
  const options = pageOptions(list.data ?? []);
  const selected = (list.data && options.find((o) => o.key === key)) || null;
  const disabled = options.filter((o) => o.page && !o.page.enabled);
  const select = (next: string) => router.push(`/admin/pages?page=${encodeURIComponent(next)}`, { scroll: false });

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6">
      <div className="-mb-4 sm:-mb-6">
        <PageHeader eyebrow="Website & content" icon={PanelsTopLeft} title="Manage Pages" description="Manage the pages and sections that users can see." />
      </div>

      {list.isError ? (
        <ErrorState error={list.error} subject="pages" onRetry={() => list.refetch()} />
      ) : (
        <>
          <PageSelector options={options} selected={selected} onSelect={select} disabled={list.isLoading} />
          {list.isLoading ? (
            <div role="status" aria-label="Loading pages" className="h-52 animate-pulse rounded-2xl border border-border bg-surface" />
          ) : selected ? (
            // Keyed: another page starts with its own search, filter and dialogs.
            <div key={selected.key} className="flex min-w-0 flex-col gap-8">
              <PageCard option={selected} />
              <PageSections option={selected} />
            </div>
          ) : (
            <EmptyState
              icon={PanelsTopLeft}
              title="Select a page to manage"
              description="Search by name above. You can then enable or disable the page and each of its sections."
              action={
                disabled.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2 text-[13px]">
                    <span className="text-muted">Disabled now:</span>
                    {disabled.map((o) => (
                      <button
                        key={o.key}
                        type="button"
                        onClick={() => select(o.key)}
                        className="rounded-lg border border-border bg-surface px-2.5 py-1.5 font-medium text-foreground transition hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        {o.title}
                      </button>
                    ))}
                  </div>
                )
              }
            />
          )}
        </>
      )}
    </div>
  );
}
