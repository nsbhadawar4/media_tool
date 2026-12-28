'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Eye, EyeOff, PanelsTopLeft, Search, SearchX, X } from 'lucide-react';
import { type ManagedPage, type PageCategory } from '@/lib/api/pages';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { Toggle } from '@/components/ui/Toggle';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { ErrorState } from '@/components/ui/ErrorState';
import { StatCard, StatCardSkeleton } from '@/components/admin/StatCard';
import { formatDate, formatRelativeTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import { FALLBACK_PAGE_ICON, PAGE_ICONS } from './pageIcons';
import { HIDE_WARNING, useManagedPages } from './useManagedPages';

const CATEGORIES: ReadonlyArray<{ value: PageCategory; label: string }> = [
  { value: 'website', label: 'Website' },
  { value: 'library', label: 'Library' },
  { value: 'learning', label: 'Learning' },
  { value: 'games', label: 'Games' },
  { value: 'account', label: 'Account' },
];

type Filter = 'all' | 'visible' | 'hidden';
const FILTERS: ReadonlyArray<{ value: Filter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'visible', label: 'Visible' },
  { value: 'hidden', label: 'Hidden' },
];

/** Who a page is for, by age. Set by the app; switching a page never changes it. */
const AUDIENCE_LABELS: Record<ManagedPage['audience'], string> = { all: 'Everyone', adult: '18+', minor: 'Under 18', admin: 'Administrators' };

/** Row layout from `lg` up; below that each row stacks as a card. */
const COLUMNS = 'lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_6rem_6rem_8rem_7.5rem] lg:items-center lg:gap-4';

/**
 * Admin → Manage Pages: which user-facing pages normal users can open. Visibility only — the sections of
 * the landing page are managed under Content → Landing page. The pages come from the app's registry,
 * their state from the database; hidden pages are refused by the server, not just left out of menus, and
 * administrators keep access to everything.
 */
export function PageManager() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [category, setCategory] = useState<'all' | PageCategory>('all');
  const [confirming, setConfirming] = useState<ManagedPage | null>(null);

  const { list, change } = useManagedPages({ onSettled: () => setConfirming(null) });
  const all = list.data ?? [];
  const visible = all.filter((p) => p.enabled).length;
  const counts: Record<Filter, number> = { all: all.length, visible, hidden: all.length - visible };

  const updatingKey = change.isPending ? change.variables.page.pageKey : null;
  const request = (page: ManagedPage, enabled: boolean) => (!enabled && HIDE_WARNING[page.pageKey] ? setConfirming(page) : change.mutate({ page, enabled }));

  const term = search.trim().toLowerCase();
  const rows = all
    .filter((p) => filter === 'all' || (filter === 'visible') === p.enabled)
    .filter((p) => category === 'all' || p.category === category)
    .filter((p) => !term || [p.title, p.route, p.description].some((text) => text.toLowerCase().includes(term)));
  const filtered = Boolean(term) || filter !== 'all' || category !== 'all';
  const clear = () => {
    setSearch('');
    setFilter('all');
    setCategory('all');
  };

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader eyebrow="Website & content" icon={PanelsTopLeft} title="Manage Pages" description="Control which pages are available to users. Pages marked 18+ stay closed to users under 18 even when visible. Administrators can always open every page." />

      <section aria-label="Page figures" className="grid grid-cols-3 gap-3 sm:gap-4">
        {list.isLoading ? (
          Array.from({ length: 3 }).map((_, i) => <StatCardSkeleton key={i} />)
        ) : (
          <>
            <StatCard index={0} icon={PanelsTopLeft} label="Total" value={String(counts.all)} />
            <StatCard index={1} icon={Eye} accent="success" label="Visible" value={String(counts.visible)} />
            <StatCard index={2} icon={EyeOff} accent="warning" label="Hidden" value={String(counts.hidden)} />
          </>
        )}
      </section>

      <section aria-label="Search and filters" className="flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3 sm:p-4">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pages…"
            aria-label="Search pages"
            className="w-full rounded-xl border border-border bg-surface-elevated py-2.5 pl-9 pr-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
          />
        </div>
        <div role="radiogroup" aria-label="Status" className="flex rounded-xl border border-border bg-surface-elevated p-1">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                filter === f.value ? 'bg-accent text-accent-foreground' : 'text-muted hover:text-foreground',
              )}
            >
              {f.label}
              <span className="ml-1 tabular-nums opacity-70">{counts[f.value]}</span>
            </button>
          ))}
        </div>
        <Select
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value as 'all' | PageCategory)}
          options={[{ value: 'all', label: 'All categories' }, ...CATEGORIES]}
        />
        {filtered && (
          <button
            type="button"
            onClick={clear}
            className="inline-flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-medium text-muted transition hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
            Clear
          </button>
        )}
      </section>

      {list.isError ? (
        <ErrorState error={list.error} subject="pages" onRetry={() => list.refetch()} />
      ) : list.isLoading ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface" role="status" aria-label="Loading pages">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-border px-4 py-4 last:border-b-0 sm:px-5">
              <div className="h-10 w-10 animate-pulse rounded-xl bg-surface-hover" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-1/4 animate-pulse rounded bg-surface-hover" />
                <div className="h-2.5 w-1/2 animate-pulse rounded bg-surface-hover" />
              </div>
              <div className="h-6 w-11 animate-pulse rounded-full bg-surface-hover" />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={SearchX} title="No matching pages" description="Try a different search, status or category." />
      ) : (
        CATEGORIES.map(({ value, label }) => {
          const group = rows.filter((p) => p.category === value);
          if (group.length === 0) return null;
          return (
            <section key={value} aria-labelledby={`pages-${value}`} className="min-w-0">
              <h2 id={`pages-${value}`} className="mb-2 px-1 text-xs font-semibold uppercase tracking-[0.12em] text-subtle">
                {label}
              </h2>
              <div className="overflow-hidden rounded-2xl border border-border bg-surface">
                <div aria-hidden className={cn('hidden border-b border-border bg-surface-hover/40 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle', COLUMNS)}>
                  <span>Page</span>
                  <span>Description</span>
                  <span>Status</span>
                  <span>Audience</span>
                  <span>Last updated</span>
                  <span className="text-right">Action</span>
                </div>
                <ul className="divide-y divide-border">
                  {group.map((page) => (
                    <PageRow key={page.pageKey} page={page} updating={updatingKey === page.pageKey} disabled={change.isPending} onChange={(enabled) => request(page, enabled)} />
                  ))}
                </ul>
              </div>
            </section>
          );
        })
      )}

      <p className="px-1 text-xs text-muted">
        Looking for the sections of the public home page? They are managed separately in{' '}
        <Link href="/admin/content/sections" className="font-medium text-accent hover:underline">
          Content → Landing page
        </Link>
        .
      </p>

      <ConfirmDialog
        isOpen={confirming !== null}
        onClose={() => !change.isPending && setConfirming(null)}
        onConfirm={() => confirming && change.mutate({ page: confirming, enabled: false })}
        title={`Hide ${confirming?.title ?? ''}?`}
        description={confirming ? HIDE_WARNING[confirming.pageKey] : ''}
        confirmLabel="Hide page"
        isLoading={change.isPending}
      />
    </div>
  );
}

function PageRow({ page, updating, disabled, onChange }: { page: ManagedPage; updating: boolean; disabled: boolean; onChange: (enabled: boolean) => void }) {
  const Icon = PAGE_ICONS[page.icon] ?? FALLBACK_PAGE_ICON;
  return (
    <li data-page={page.pageKey} aria-busy={updating} className={cn('flex flex-col gap-3 px-4 py-4 sm:px-5', COLUMNS)}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', page.enabled ? 'border-accent/25 bg-accent/10 text-accent' : 'border-border bg-surface-hover text-muted')}>
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-foreground">{page.title}</h3>
          <code className="block truncate font-mono text-xs text-muted">{page.route}</code>
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-[13px] text-foreground-soft">{page.description}</p>
        {page.enabled && page.closedBy && (
          <p className="mt-1 flex items-start gap-1.5 text-xs text-warning">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            <span>Closed for users while {page.closedBy} is hidden.</span>
          </p>
        )}
        {page.featureOff && (
          <p className="mt-1 flex items-start gap-1.5 text-xs text-warning">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            <span>
              The {page.title} feature is also switched off in{' '}
              <Link href={`/admin/content/${page.pageKey}`} className="font-medium underline">
                Content
              </Link>
              , so users can’t open it.
            </span>
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 max-[359px]:flex-wrap lg:contents">
        <span className={cn('inline-flex items-center gap-2 text-[13px] font-semibold', page.enabled ? 'text-success' : 'text-muted')}>
          <span aria-hidden className={cn('h-2 w-2 rounded-full', page.enabled ? 'bg-success' : 'border border-muted')} />
          {page.enabled ? 'Visible' : 'Hidden'}
        </span>
        <span className="text-xs text-muted">
          <span className="sr-only">Audience: </span>
          <Badge variant={page.audience === 'all' ? 'default' : 'accent'}>{AUDIENCE_LABELS[page.audience]}</Badge>
        </span>
        <span className="min-w-0 text-right text-xs text-muted lg:text-left">
          {page.updatedBy ? (
            <>
              <time dateTime={page.updatedAt} title={formatDate(page.updatedAt)}>
                {formatRelativeTime(page.updatedAt)}
              </time>
              <span className="block truncate text-subtle" title={page.updatedBy.email ?? undefined}>
                {page.updatedBy.name || page.updatedBy.email || 'Administrator'}
              </span>
            </>
          ) : (
            'Never changed'
          )}
        </span>
        <span className="flex shrink-0 items-center justify-end gap-2.5">
          <span aria-live="polite" className="text-xs font-medium text-muted">
            {updating ? (
              <span className="inline-flex items-center gap-1.5">
                <Spinner className="h-3.5 w-3.5" />
                Updating…
              </span>
            ) : page.enabled ? (
              'Hide'
            ) : (
              'Show'
            )}
          </span>
          <Toggle checked={page.enabled} onChange={onChange} label={`${page.title} visible to users`} disabled={disabled} />
        </span>
      </div>
    </li>
  );
}
