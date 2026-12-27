'use client';

import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, ChevronDown, ChevronUp, ExternalLink, Eye, EyeOff, Globe2, LayoutTemplate, PencilLine, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { adminContentApi, type AdminContentItem } from '@/lib/api/adminContent';
import { LIFECYCLE_KEY, lifecycleApi } from '@/lib/api/contentLifecycle';
import { APP_AREA_SECTIONS, CUSTOM_SECTION_EFFECT, FEATURE_SECTIONS, SECTION_EFFECTS } from '@/lib/content/sections';
import { useToast } from '@/lib/toast/ToastContext';
import { PageHeader } from '@/components/ui/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Toggle';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { formatDate, formatRelativeTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import { ContentNav } from './ContentNav';
import { LandingPageSwitch } from './LandingPageSwitch';
import type { ContentTypeInfo } from './contentTypes';
import { ContentFormDialog } from './ContentFormDialog';

type Filter = 'all' | 'on' | 'off' | 'archived';
const FILTERS: Array<{ value: Filter; label: string; dot?: string }> = [
  { value: 'all', label: 'All' },
  { value: 'on', label: 'On', dot: 'bg-success' },
  { value: 'off', label: 'Off', dot: 'bg-border-strong' },
  { value: 'archived', label: 'Archived' },
];

/** A section is ON when it is both enabled and visible; the page shows that one state. */
const isOn = (s: AdminContentItem) => s.isEnabled && s.isVisible;
const effectOf = (s: AdminContentItem) => (s.source === 'admin' ? CUSTOM_SECTION_EFFECT : (SECTION_EFFECTS[s.key] ?? CUSTOM_SECTION_EFFECT));

/** Sections whose OFF switch reaches past one home page block: turning them off is flagged as such. */
const WIDE_EFFECT = new Set(['hero', 'contact', ...Object.keys(APP_AREA_SECTIONS)]);
const closesAppArea = (s: AdminContentItem) => s.key in APP_AREA_SECTIONS;
/** Games / Kid Games: ON is the feature's master switch; the home page block is its own switch. */
const isFeature = (s: AdminContentItem) => s.source === 'code' && FEATURE_SECTIONS.has(s.key);
/** The block is on the public home page right now. */
const onLanding = (s: AdminContentItem) => !s.archivedAt && isOn(s) && (!isFeature(s) || s.showOnLanding);

const rowId = (s: AdminContentItem) => `section-${s.id}`;

const iconButton =
  'flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-surface-hover hover:text-foreground disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40';

/**
 * /admin/content/sections: every public website section with one ON/OFF switch, its display
 * order and who changed it last. Everything is read from and written to the server, which checks
 * the administrator role on each call and writes the audit log ("Section Enabled / Disabled /
 * Reordered"); the site reads the result on its next request — no rebuild, no browser storage.
 */
export function SectionManager({ info }: { info: ContentTypeInfo }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<AdminContentItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [turningOff, setTurningOff] = useState<AdminContentItem | null>(null);
  const [archiving, setArchiving] = useState<AdminContentItem | null>(null);
  const [deleting, setDeleting] = useState<AdminContentItem | null>(null);

  // A website has a handful of sections: all of them at once, filtered here.
  const list = useQuery({
    queryKey: ['admin', 'content', 'items', { type: 'section', status: 'all', sort: 'order', limit: 100 }],
    queryFn: () => adminContentApi.list({ type: 'section', status: 'all', sort: 'order', page: 1, limit: 100 }),
  });
  const all = useMemo(() => list.data?.data ?? [], [list.data]);
  const live = all.filter((s) => !s.archivedAt);
  const counts: Record<Filter, number> = { all: live.length, on: live.filter(isOn).length, off: live.filter((s) => !isOn(s)).length, archived: all.length - live.length };

  const term = search.trim().toLowerCase();
  const rows = all
    .filter((s) => (filter === 'archived' ? s.archivedAt : !s.archivedAt))
    .filter((s) => filter === 'all' || filter === 'archived' || (filter === 'on') === isOn(s))
    .filter((s) => !term || s.title.toLowerCase().includes(term) || s.key.includes(term) || s.description.toLowerCase().includes(term));
  const filtered = Boolean(term) || filter !== 'all';
  // Positions are among all live sections, so they're only moved while all of them are in view.
  const canReorder = !filtered;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'content'] });
    void queryClient.invalidateQueries({ queryKey: ['content', 'catalog'] });
    void queryClient.invalidateQueries({ queryKey: LIFECYCLE_KEY });
  };
  const onError = (err: Error) => toast.error(err.message);

  const setState = useMutation({
    mutationFn: ({ item, on }: { item: AdminContentItem; on: boolean }) =>
      adminContentApi.update(item.id, on ? { isEnabled: true, isVisible: true } : { isEnabled: false }),
    onSuccess: (res, { on }) => {
      toast.success(on ? `“${res.data.title}” is on — visitors see it on their next page load` : `“${res.data.title}” is off`);
      setTurningOff(null);
      refresh();
    },
    onError,
  });
  const move = useMutation({
    mutationFn: ({ id, direction }: { id: string; direction: 'up' | 'down' }) => adminContentApi.move(id, direction),
    onSuccess: (res) => {
      if (res.message?.startsWith('Already')) toast.info(res.message);
      refresh();
    },
    onError,
  });
  const archive = useMutation({
    mutationFn: (id: string) => adminContentApi.archive(id),
    onSuccess: (res) => {
      toast.success(`Archived “${res.data.title}” — restore it any time from Archived`);
      setArchiving(null);
      refresh();
    },
    onError,
  });
  /** Delete: to Admin → Trash / Deleted, from the list or from Archived. Only there can it be deleted for good. */
  const remove = useMutation({
    mutationFn: async (item: AdminContentItem) => {
      const ref = { kind: 'section', id: item.id } as const;
      if (!item.archivedAt) return lifecycleApi.trash(ref);
      const [outcome] = (await lifecycleApi.moveToTrash([ref])).data.results;
      if (!outcome?.ok) throw new Error(outcome?.message ?? 'The section could not be deleted');
    },
    onSuccess: (_res, item) => {
      toast.success(`Deleted “${item.title}” — it is in Trash / Deleted`);
      setDeleting(null);
      refresh();
    },
    onError,
  });
  const restore = useMutation({
    mutationFn: (id: string) => adminContentApi.restore(id),
    onSuccess: (res) => {
      toast.success(`Restored “${res.data.title}”`);
      refresh();
    },
    onError,
  });
  const setLanding = useMutation({
    mutationFn: ({ item, on }: { item: AdminContentItem; on: boolean }) => adminContentApi.update(item.id, { showOnLanding: on }),
    onSuccess: (res, { on }) => {
      toast.success(on ? `The ${res.data.title} block is on the landing page` : `The ${res.data.title} block is off the landing page — the feature stays on for signed-in users`);
      refresh();
    },
    onError,
  });
  const busy = setState.isPending || move.isPending || archive.isPending || restore.isPending || remove.isPending || setLanding.isPending;

  const toggle = (item: AdminContentItem, on: boolean) => {
    if (on) setState.mutate({ item, on: true });
    else setTurningOff(item);
  };

  /** From the page map to that section's row, whatever is being searched or filtered. */
  const jumpTo = (item: AdminContentItem) => {
    flushSync(() => {
      setSearch('');
      setFilter('all');
    });
    const row = document.getElementById(rowId(item));
    row?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    row?.focus({ preventScroll: true });
  };

  const position = (item: AdminContentItem) => live.findIndex((s) => s.id === item.id) + 1;
  const arrow = (item: AdminContentItem, direction: 'up' | 'down') => {
    const Icon = direction === 'up' ? ChevronUp : ChevronDown;
    return (
      <button
        type="button"
        onClick={() => move.mutate({ id: item.id, direction })}
        disabled={!canReorder || busy || position(item) === (direction === 'up' ? 1 : live.length)}
        aria-label={`Move ${item.title} ${direction}`}
        title={canReorder ? `Move ${direction}` : 'Clear the search and filter to reorder'}
        className={cn(iconButton, 'h-6 w-9')}
      >
        <Icon className="h-4 w-4" />
      </button>
    );
  };
  /** Position on the page, between the arrows that change it. */
  const reorder = (item: AdminContentItem) => (
    <div className="flex shrink-0 flex-col items-center">
      {arrow(item, 'up')}
      <span
        title="Position on the site"
        className={cn(
          'flex h-8 w-9 items-center justify-center rounded-lg border text-sm font-bold tabular-nums',
          isOn(item) ? 'border-accent/30 bg-accent/10 text-accent' : 'border-dashed border-border-strong text-muted',
        )}
      >
        {position(item)}
      </span>
      {arrow(item, 'down')}
    </div>
  );
  const status = (item: AdminContentItem) => (
    <label className="ml-auto flex shrink-0 items-center gap-2.5" title={isFeature(item) ? 'The whole feature: app pages, dashboard block and links' : undefined}>
      <span className={cn('whitespace-nowrap text-xs font-semibold', isOn(item) ? 'text-success' : 'text-muted')}>
        {isFeature(item) ? 'Feature ' : ''}
        {isOn(item) ? 'On' : 'Off'}
      </span>
      <Toggle checked={isOn(item)} onChange={(v) => toggle(item, v)} label={isFeature(item) ? `${item.title} feature on` : `${item.title} on`} disabled={busy} />
    </label>
  );
  /** Games / Kid Games: the home page block has a switch of its own, under the feature's. */
  const landingSwitch = (item: AdminContentItem) => (
    <label className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2.5">
      <span className="flex min-w-0 items-start gap-2 text-xs">
        <Globe2 className={cn('mt-px h-3.5 w-3.5 shrink-0', onLanding(item) ? 'text-success' : 'text-muted')} aria-hidden />
        <span className="min-w-0">
          <span className="font-semibold text-foreground">Show on the home page</span>
          <span className="block text-muted">{isOn(item) ? 'Signed-in users keep the feature either way.' : 'Turn the feature on first.'}</span>
        </span>
      </span>
      <Toggle checked={item.showOnLanding} onChange={(v) => setLanding.mutate({ item, on: v })} label={`${item.title} on the landing page`} disabled={busy || !isOn(item)} />
    </label>
  );
  const dangerButton = cn(iconButton, 'hover:bg-danger/10 hover:text-danger focus-visible:ring-danger/40');
  const actions = (item: AdminContentItem) => (
    <div className="flex shrink-0 items-center gap-0.5">
      {item.archivedAt ? (
        <Button variant="secondary" size="sm" onClick={() => restore.mutate(item.id)} disabled={busy}>
          <ArchiveRestore className="h-3.5 w-3.5" />
          Restore
        </Button>
      ) : (
        <>
          <button type="button" onClick={() => setEditing(item)} aria-label={`Edit ${item.title}`} title="Edit title and description" className={iconButton}>
            <PencilLine className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setArchiving(item)} disabled={busy} aria-label={`Archive ${item.title}`} title="Archive" className={iconButton}>
            <Archive className="h-4 w-4" />
          </button>
        </>
      )}
      <button type="button" onClick={() => setDeleting(item)} disabled={busy} aria-label={`Delete ${item.title}`} title="Delete" className={dangerButton}>
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="-mb-3 sm:-mb-5">
        <PageHeader
          eyebrow="Content"
          icon={LayoutTemplate}
          title="Landing page"
          description="Choose what visitors see on the home page, and in what order."
          actions={
            <>
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-surface px-5 text-sm font-semibold text-foreground transition hover:border-border-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <ExternalLink className="h-4 w-4" aria-hidden />
                View page
              </a>
              <Button onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" />
                Add section
              </Button>
            </>
          }
        />
      </div>
      <ContentNav />
      <LandingPageSwitch />

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Summary and filters" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface">
            <Summary sections={live} loading={list.isLoading} />
            <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border p-3 sm:px-5">
              <div role="radiogroup" aria-label="Status" className="flex max-w-full flex-wrap gap-1">
                {FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    role="radio"
                    aria-checked={filter === f.value}
                    onClick={() => setFilter(f.value)}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:px-3',
                      filter === f.value ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-surface-hover hover:text-foreground',
                    )}
                  >
                    {f.dot && <span aria-hidden className={cn('h-2 w-2 rounded-full', f.dot)} />}
                    {f.label}
                    <span className="tabular-nums opacity-70">{counts[f.value]}</span>
                  </button>
                ))}
              </div>
              <div className="relative min-w-0 flex-1 basis-48">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search sections…"
                  aria-label="Search sections"
                  className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
                />
              </div>
              {filtered && (
                <button
                  type="button"
                  onClick={() => (setSearch(''), setFilter('all'))}
                  className="inline-flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-medium text-muted transition hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                  Clear
                </button>
              )}
            </div>
          </section>

          {/* The map stands beside the list on wide screens; here it opens on demand. */}
          {!list.isLoading && !list.isError && (
            <details className="group rounded-2xl border border-border bg-surface xl:hidden">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 [&::-webkit-details-marker]:hidden">
                <Eye className="h-4 w-4 text-accent" aria-hidden />
                Home page preview
                <ChevronDown className="ml-auto h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="border-t border-border p-4">
                <PageMap sections={live} onPick={jumpTo} />
              </div>
            </details>
          )}

          {list.isError ? (
            <ErrorState error={list.error} subject="sections" onRetry={() => list.refetch()} />
          ) : list.isLoading ? (
            <div className="flex flex-col gap-2.5" role="status" aria-label="Loading">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4 rounded-2xl border border-border bg-surface px-4 py-6">
                  <div className="h-9 w-9 animate-pulse rounded-xl bg-surface-hover" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-1/4 animate-pulse rounded bg-surface-hover" />
                    <div className="h-2.5 w-1/2 animate-pulse rounded bg-surface-hover" />
                  </div>
                  <div className="h-6 w-11 animate-pulse rounded-full bg-surface-hover" />
                </div>
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={LayoutTemplate}
              title={filtered ? 'No matching sections' : 'No sections yet'}
              description={filtered ? 'Try a different search or status.' : 'Add one with “Add section”.'}
            />
          ) : (
            <ol aria-label="Sections, in page order" className={cn('flex min-w-0 flex-col gap-2.5 transition-opacity', list.isFetching && 'opacity-70')}>
              {rows.map((item) => (
                <li
                  key={item.id}
                  id={rowId(item)}
                  tabIndex={-1}
                  className={cn(
                    'flex min-w-0 items-start gap-3 rounded-2xl border p-3 transition-colors focus:border-accent focus:bg-accent/10 focus:outline-none sm:gap-4 sm:px-4',
                    item.archivedAt || !isOn(item) ? 'border-dashed border-border-strong bg-transparent' : 'border-border bg-surface hover:border-accent/40',
                  )}
                >
                  {!item.archivedAt && reorder(item)}
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <h2 className="min-w-0 break-words text-[15px] font-semibold text-foreground">{item.title}</h2>
                        <code className="rounded bg-surface-hover px-1.5 py-0.5 font-mono text-[11px] text-muted">{item.key}</code>
                        {item.source === 'admin' && (
                          <Badge variant="accent">
                            <Sparkles className="h-3 w-3" aria-hidden />
                            Added here
                          </Badge>
                        )}
                        {item.archivedAt && <Badge>Archived</Badge>}
                      </div>
                      {!item.archivedAt && status(item)}
                    </div>
                    {item.description && <p className="mt-1 text-[13px] leading-relaxed text-foreground-soft">{item.description}</p>}
                    {!item.archivedAt && isFeature(item) && landingSwitch(item)}
                    <div className="mt-1.5 flex items-end justify-between gap-3">
                      <div className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                        <p className="flex items-start gap-1.5">
                          <EyeOff className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                          <span>Off hides: {effectOf(item)}</span>
                        </p>
                        <p>
                          Updated{' '}
                          <time dateTime={item.updatedAt} title={formatDate(item.updatedAt)}>
                            {formatRelativeTime(item.updatedAt)}
                          </time>{' '}
                          · <span title={item.updatedBy?.email ?? undefined}>{item.updatedBy ? item.updatedBy.name || item.updatedBy.email || 'Administrator' : 'App default'}</span>
                        </p>
                      </div>
                      {actions(item)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <aside aria-label="Home page preview" className="hidden rounded-2xl border border-border bg-surface p-4 xl:sticky xl:top-20 xl:block xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Eye className="h-4 w-4 text-accent" aria-hidden />
            Home page preview
          </h2>
          <p className="mb-3 mt-1 text-xs text-muted">What visitors see, top to bottom. Pick one to find it in the list.</p>
          <PageMap sections={live} onPick={jumpTo} />
        </aside>
      </div>

      <ContentFormDialog info={info} item={editing} open={editing !== null} onClose={() => setEditing(null)} onSaved={refresh} />
      <ContentFormDialog info={info} item={null} open={creating} onClose={() => setCreating(false)} onSaved={refresh} />
      <ConfirmDialog
        isOpen={turningOff !== null}
        onClose={() => !setState.isPending && setTurningOff(null)}
        onConfirm={() => turningOff && setState.mutate({ item: turningOff, on: false })}
        title={`Turn “${turningOff?.title ?? ''}” off?`}
        description={
          turningOff
            ? `Visitors stop seeing it on their next page load. This hides: ${effectOf(turningOff)}.${closesAppArea(turningOff) ? ' Signed-in users lose access to it too.' : ''} You can turn it back on at any time.`
            : ''
        }
        confirmLabel="Turn off"
        isDangerous={turningOff ? WIDE_EFFECT.has(turningOff.key) : false}
        isLoading={setState.isPending}
      />
      <ConfirmDialog
        isOpen={archiving !== null}
        onClose={() => !archive.isPending && setArchiving(null)}
        onConfirm={() => archiving && archive.mutate(archiving.id)}
        title={`Archive “${archiving?.title ?? ''}”?`}
        description="It disappears from the site, like a section switched off. Nothing is deleted: restore it from the Archived filter at any time."
        confirmLabel="Archive"
        isDangerous={false}
        isLoading={archive.isPending}
      />
      <ConfirmDialog
        isOpen={deleting !== null}
        onClose={() => !remove.isPending && setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
        title={`Delete “${deleting?.title ?? ''}”?`}
        description={
          deleting
            ? `It leaves the site and this list, and moves to Trash / Deleted. ${deleting.archivedAt ? '' : `This hides: ${effectOf(deleting)}. `}${deleting.source === 'admin' ? 'You can restore it there, or delete it forever.' : 'It is part of the app, so it can always be restored from there.'}`
            : ''
        }
        confirmLabel="Delete"
        isDangerous
        isLoading={remove.isPending}
      />
    </div>
  );
}

/** How much of the page is showing: one bar segment per section, in page order. */
function Summary({ sections, loading }: { sections: AdminContentItem[]; loading: boolean }) {
  const shown = sections.filter(onLanding).length;
  const appOnly = sections.filter((s) => isOn(s) && !onLanding(s)).length;
  if (loading) {
    return (
      <div className="space-y-3 p-4 sm:px-5">
        <div className="h-6 w-52 animate-pulse rounded bg-surface-hover" />
        <div className="h-2 animate-pulse rounded-full bg-surface-hover" />
      </div>
    );
  }
  return (
    <div className="p-4 sm:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-foreground-soft">
          <span className="mr-1 text-2xl font-bold tabular-nums text-foreground">{shown}</span> of {sections.length} sections are on the home page
        </p>
        {appOnly > 0 && (
          <p className="inline-flex items-center gap-1.5 text-xs text-muted">
            <span aria-hidden className="h-2 w-2 rounded-full bg-warning" />
            {appOnly} on for signed-in users only
          </p>
        )}
      </div>
      <div aria-hidden className="mt-3 flex gap-1">
        {sections.map((s) => (
          <span key={s.id} title={s.title} className={cn('h-2 min-w-0 flex-1 rounded-full', onLanding(s) ? 'bg-success' : isOn(s) ? 'bg-warning' : 'bg-border-strong')} />
        ))}
      </div>
    </div>
  );
}

/**
 * The public home page from top to bottom, as saved: what visitors get, in order. A picture of the
 * configuration: nothing here changes it, each block leads to its row in the list.
 */
function PageMap({ sections, onPick }: { sections: AdminContentItem[]; onPick: (item: AdminContentItem) => void }) {
  const shown = sections.filter(onLanding);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background">
      <div aria-hidden className="flex items-center gap-1 border-b border-border px-3 py-2">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 w-1.5 rounded-full bg-border-strong" />
        ))}
      </div>
      <ol className="flex flex-col gap-1 p-2" aria-label="Sections visitors see, in order">
        {shown.length === 0 && <li className="p-2 text-xs text-muted">Nothing is shown: every section is off.</li>}
        {shown.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className={cn(
                'flex w-full items-center rounded-lg border px-3 text-left text-xs font-medium transition hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                s.key === 'hero' ? 'min-h-14 border-accent/30 bg-accent/10 text-foreground' : 'min-h-8 border-border bg-surface text-foreground-soft',
              )}
            >
              <span className="truncate">{s.title}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
