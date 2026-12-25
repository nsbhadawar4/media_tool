'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ExternalLink,
  Eye,
  EyeOff,
  FileClock,
  FilterX,
  FolderTree,
  Landmark,
  PencilLine,
  Plus,
  SearchX,
  Send,
  SlidersHorizontal,
  Star,
  StarOff,
  Trash2,
  Undo2,
} from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi, type KnowledgeArticleRow, type KnowledgeListQuery, type KnowledgeView } from '@/lib/api/knowledge';
import { resolveAssetUrl } from '@/lib/api/client';
import { useToast } from '@/lib/toast/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Toggle } from '@/components/ui/Toggle';
import { Pagination } from '@/components/ui/Pagination';
import { DropdownMenu, type DropdownMenuItem } from '@/components/ui/DropdownMenu';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DangerConfirmDialog } from '@/components/ui/DangerConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatRelativeTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import { KnowledgeStatCards } from './KnowledgeStatCards';

const PAGE_SIZE = 20;

/** Each tab is its own address, so the sidebar entries (Published, Drafts, Archived) open the right one. */
export const VIEW_PATH: Record<KnowledgeView, string> = {
  all: '/admin/knowledge',
  published: '/admin/knowledge/published',
  draft: '/admin/knowledge/drafts',
  disabled: '/admin/knowledge/disabled',
  archived: '/admin/knowledge/archived',
};

const VIEW_TITLE: Record<KnowledgeView, string> = {
  all: 'All Articles',
  published: 'Published articles',
  draft: 'Draft articles',
  disabled: 'Disabled articles',
  archived: 'Archived articles',
};

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const eventDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const errorText = (err: unknown) => (err instanceof Error && err.message ? err.message : 'Something went wrong');

type Pending = { action: 'archive' | 'delete'; row: KnowledgeArticleRow } | null;

interface Filters {
  category: string;
  enabled: KnowledgeListQuery['enabled'];
  featured: KnowledgeListQuery['featured'];
  dateField: KnowledgeListQuery['dateField'];
  from: string;
  to: string;
  sort: KnowledgeListQuery['sort'];
}
const NO_FILTERS: Filters = { category: '', enabled: 'any', featured: 'any', dateField: 'updatedAt', from: '', to: '', sort: 'recent' };

/**
 * Admin → Knowledge Hub: the article list. Tabs (All | Published | Drafts | Disabled | Archived) with
 * live counts, search (debounced), category / enabled / featured / date filters, sort and pages; a
 * table on wide screens and cards on phones. Every action applies at once, destructive ones ask first.
 */
export function KnowledgeList({ view, featuredOnly }: { view: KnowledgeView; featuredOnly?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  // Debounced, so typing a word sends one request rather than one per key.
  const deferredSearch = useDebounce(search.trim(), 350);
  const [filters, setFilters] = useState<Filters>(featuredOnly ? { ...NO_FILTERS, featured: 'yes' } : NO_FILTERS);
  const [showFilters, setShowFilters] = useState(Boolean(featuredOnly));
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState<Pending>(null);

  const stats = useQuery({ queryKey: [...KNOWLEDGE_KEY, 'stats'], queryFn: async ({ signal }) => (await knowledgeApi.stats(signal)).data });
  const categories = useQuery({ queryKey: [...KNOWLEDGE_KEY, 'categories'], queryFn: async ({ signal }) => (await knowledgeApi.categories(signal)).data });
  const params: KnowledgeListQuery = {
    q: deferredSearch,
    view,
    category: filters.category || undefined,
    enabled: filters.enabled,
    featured: filters.featured,
    dateField: filters.dateField,
    from: filters.from || undefined,
    to: filters.to || undefined,
    sort: filters.sort,
    page,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: [...KNOWLEDGE_KEY, 'list', params],
    queryFn: async ({ signal }) => knowledgeApi.list(params, signal),
    placeholderData: (prev) => prev,
  });
  const rows = list.data?.data ?? [];
  // Archiving / deleting / moving the last row of a later page leaves that page empty: step back to the last one that exists.
  const lastPage = Math.max(1, list.data?.meta?.totalPages ?? 1);
  if (list.data?.meta && !list.isFetching && page > lastPage) setPage(lastPage);
  const activeFilters = (Object.keys(NO_FILTERS) as Array<keyof Filters>).filter((k) => k !== 'sort' && k !== 'dateField' && filters[k] !== NO_FILTERS[k]).length;
  const filtered = Boolean(deferredSearch || activeFilters);
  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => (setFilters((f) => ({ ...f, [key]: value })), setPage(1));

  const refresh = () => void queryClient.invalidateQueries({ queryKey: KNOWLEDGE_KEY });
  const done = (message?: string) => {
    if (message) toast.success(message);
    setPending(null);
    refresh();
  };
  const onError = (err: unknown) => toast.error(errorText(err));

  const act = useMutation({
    mutationFn: async ({ kind, row }: { kind: 'publish' | 'unpublish' | 'archive' | 'restore' | 'enable' | 'disable' | 'feature' | 'unfeature'; row: KnowledgeArticleRow }) => {
      switch (kind) {
        case 'publish':
          return knowledgeApi.publish(row.id);
        case 'unpublish':
          return knowledgeApi.unpublish(row.id);
        case 'archive':
          return knowledgeApi.archive(row.id);
        case 'restore':
          return knowledgeApi.restore(row.id);
        case 'enable':
        case 'disable':
          return knowledgeApi.setEnabled(row.id, kind === 'enable');
        case 'feature':
        case 'unfeature':
          return knowledgeApi.setFeatured(row.id, kind === 'feature');
      }
    },
    onSuccess: (res) => done(res.message),
    onError,
  });
  const remove = useMutation({
    mutationFn: (row: KnowledgeArticleRow) => knowledgeApi.deleteForever(row.id),
    onSuccess: (res) => done(res.message ?? 'Article permanently deleted'),
    onError,
  });

  const menuFor = (row: KnowledgeArticleRow): DropdownMenuItem[] => {
    const items: DropdownMenuItem[] = [
      { label: 'View', icon: <Eye className="h-4 w-4" />, onClick: () => router.push(`/admin/knowledge/${row.id}/preview`) },
      { label: 'Edit', icon: <PencilLine className="h-4 w-4" />, onClick: () => router.push(`/admin/knowledge/${row.id}/edit`) },
    ];
    if (row.status === 'published' && row.isEnabled && row.category?.isEnabled) {
      items.push({ label: 'Open public page', icon: <ExternalLink className="h-4 w-4" />, onClick: () => window.open(`/history/${row.slug}`, '_blank', 'noopener') });
    }
    if (row.status !== 'archived') {
      items.push(
        row.isEnabled
          ? { label: 'Disable', icon: <EyeOff className="h-4 w-4" />, onClick: () => act.mutate({ kind: 'disable', row }), divider: true }
          : { label: 'Enable', icon: <Eye className="h-4 w-4" />, onClick: () => act.mutate({ kind: 'enable', row }), divider: true },
        row.status === 'published'
          ? { label: 'Unpublish', icon: <Undo2 className="h-4 w-4" />, onClick: () => act.mutate({ kind: 'unpublish', row }) }
          : { label: 'Publish', icon: <Send className="h-4 w-4" />, onClick: () => act.mutate({ kind: 'publish', row }) },
        row.featured
          ? { label: 'Remove from Featured', icon: <StarOff className="h-4 w-4" />, onClick: () => act.mutate({ kind: 'unfeature', row }) }
          : { label: 'Mark as Featured', icon: <Star className="h-4 w-4" />, onClick: () => act.mutate({ kind: 'feature', row }) },
        { label: 'Archive', icon: <Archive className="h-4 w-4" />, onClick: () => setPending({ action: 'archive', row }), danger: true, divider: true },
      );
    } else {
      items.push(
        { label: 'Restore as draft', icon: <ArchiveRestore className="h-4 w-4" />, onClick: () => act.mutate({ kind: 'restore', row }), divider: true },
        { label: 'Delete permanently', icon: <Trash2 className="h-4 w-4" />, onClick: () => setPending({ action: 'delete', row }), danger: true, divider: true },
      );
    }
    return items;
  };

  const s = stats.data;
  const tabs: Array<{ value: KnowledgeView; label: string; count?: number }> = [
    { value: 'all', label: 'All', count: s?.total },
    { value: 'published', label: 'Published', count: s?.published },
    { value: 'draft', label: 'Drafts', count: s?.drafts },
    { value: 'disabled', label: 'Disabled', count: s?.disabled },
    { value: 'archived', label: 'Archived', count: s?.archived },
  ];
  const busy = act.isPending || remove.isPending;
  const noCategories = categories.data && categories.data.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Landmark}
        eyebrow="Knowledge Hub"
        title={featuredOnly ? 'Featured articles' : VIEW_TITLE[view]}
        description="History, general knowledge, science, music and more — written here, shown to visitors at /history once published and enabled."
        actions={
          <>
            <Link href="/history" target="_blank" className="mk-btn-ghost inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium text-foreground">
              <ExternalLink aria-hidden className="h-4 w-4" />
              Public page
            </Link>
            <Link href="/admin/knowledge/categories" className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover">
              <FolderTree aria-hidden className="h-4 w-4" />
              Categories
            </Link>
            <Link href="/admin/knowledge/new" className="btn-primary inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-accent-foreground">
              <Plus aria-hidden className="h-4 w-4" />
              Add Article
            </Link>
          </>
        }
      />

      {/* On phones the tabs below already carry the counts, so the six cards don't push the list off-screen. */}
      {view === 'all' && !featuredOnly && (
        <div className="hidden sm:block">
          <KnowledgeStatCards />
        </div>
      )}

      {/* The tabs are links: each is its own page (and the sidebar's Published / Drafts / Archived entries). */}
      <nav aria-label="Article tabs" className="app-no-scrollbar relative inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1">
        {tabs.map((t) => {
          const active = t.value === view && !featuredOnly;
          return (
            <Link
              key={t.value}
              href={VIEW_PATH[t.value]}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors lg:min-h-8',
                active ? 'border border-border-strong bg-surface-elevated text-foreground shadow-card' : 'border border-transparent text-muted hover:text-foreground',
              )}
            >
              {t.label}
              {t.count !== undefined && <span className={cn('text-xs tabular-nums', active ? 'text-accent-2' : 'text-subtle')}>{t.count}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-3 rounded-2xl border border-border bg-surface p-3 shadow-card sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchInput value={search} onChange={(v) => (setSearch(v), setPage(1))} placeholder="Search title, description, tags, people, place…" className="sm:max-w-md sm:flex-1" />
          <div className="flex gap-2 sm:ml-auto">
            <Select
              aria-label="Sort"
              value={filters.sort}
              onChange={(e) => setFilter('sort', e.target.value as Filters['sort'])}
              options={[
                { label: 'Recently updated', value: 'recent' },
                { label: 'Oldest updated', value: 'oldest' },
                { label: 'Recently published', value: 'published' },
                { label: 'Title A–Z', value: 'title' },
                { label: 'Event date — oldest', value: 'eventDate' },
                { label: 'Event date — newest', value: 'eventDateDesc' },
              ]}
              className="h-10 sm:w-48"
            />
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={cn(
                'inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors',
                showFilters || activeFilters ? 'border-accent/50 bg-accent/10 text-foreground' : 'border-border bg-surface-elevated text-foreground-soft hover:bg-surface-hover',
              )}
            >
              <SlidersHorizontal aria-hidden className="h-4 w-4" />
              Filters
              {activeFilters > 0 && <span className="rounded-md bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">{activeFilters}</span>}
            </button>
          </div>
        </div>
        {showFilters && (
          <div className="anim-rise-scale grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <FilterField label="Category">
              <Select
                aria-label="Category"
                value={filters.category}
                onChange={(e) => setFilter('category', e.target.value)}
                options={[{ label: 'All categories', value: '' }, ...(categories.data ?? []).map((c) => ({ label: c.name, value: c.id }))]}
                className="w-full"
              />
            </FilterField>
            <FilterField label="Enabled">
              <Select
                aria-label="Enabled"
                value={filters.enabled}
                onChange={(e) => setFilter('enabled', e.target.value as Filters['enabled'])}
                options={[
                  { label: 'Enabled or disabled', value: 'any' },
                  { label: 'Enabled', value: 'enabled' },
                  { label: 'Disabled', value: 'disabled' },
                ]}
                className="w-full"
              />
            </FilterField>
            <FilterField label="Featured">
              <Select
                aria-label="Featured"
                value={filters.featured}
                onChange={(e) => setFilter('featured', e.target.value as Filters['featured'])}
                options={[
                  { label: 'Any', value: 'any' },
                  { label: 'Featured', value: 'yes' },
                  { label: 'Not featured', value: 'no' },
                ]}
                className="w-full"
              />
            </FilterField>
            <FilterField label="Date of">
              <Select
                aria-label="Date to filter by"
                value={filters.dateField}
                onChange={(e) => setFilter('dateField', e.target.value as Filters['dateField'])}
                options={[
                  { label: 'Last updated', value: 'updatedAt' },
                  { label: 'Event / history date', value: 'eventDate' },
                  { label: 'Published', value: 'publishedAt' },
                  { label: 'Created', value: 'createdAt' },
                ]}
                className="w-full"
              />
            </FilterField>
            <FilterField label="From">
              <input type="date" aria-label="From date" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter('from', e.target.value)} className={DATE_INPUT} />
            </FilterField>
            <FilterField label="To">
              <input type="date" aria-label="To date" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter('to', e.target.value)} className={DATE_INPUT} />
            </FilterField>
            {activeFilters > 0 && (
              <button type="button" onClick={() => (setFilters((f) => ({ ...NO_FILTERS, sort: f.sort })), setPage(1))} className="inline-flex h-9 items-center gap-1.5 self-end text-sm font-medium text-accent-2 hover:underline sm:col-span-2 lg:col-span-3 xl:col-span-6">
                <FilterX aria-hidden className="h-4 w-4" />
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {list.isError && !list.data ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} subject="articles" />
      ) : list.isLoading ? (
        <div className="space-y-2 rounded-2xl border border-border bg-surface p-4 shadow-card" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-12 w-16 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3 rounded" />
                <Skeleton className="h-3 w-1/3 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        filtered ? (
          <EmptyState icon={SearchX} title="Nothing matches" description="Try another search, or clear the filters." />
        ) : view === 'archived' ? (
          <EmptyState icon={Archive} title="Nothing archived" description="Archived articles appear here. Restore one as a draft, or delete it permanently." />
        ) : view === 'disabled' ? (
          <EmptyState icon={EyeOff} title="No disabled articles" description="Articles you switch off are listed here; visitors never see them." />
        ) : view === 'all' || view === 'draft' ? (
          <EmptyState
            icon={view === 'draft' ? FileClock : Landmark}
            title={view === 'draft' ? 'No drafts' : 'No articles yet'}
            description={noCategories ? 'Start by creating categories (History, Music, Science…), then write your first article.' : 'Write your first article: a war, an independence day, a discovery or the story of a song.'}
            action={
              <Link href={noCategories ? '/admin/knowledge/categories' : '/admin/knowledge/new'} className="btn-primary inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-accent-foreground">
                <Plus aria-hidden className="h-4 w-4" />
                {noCategories ? 'Create categories' : 'Add Article'}
              </Link>
            }
          />
        ) : (
          <EmptyState icon={Send} title="Nothing published yet" description="Publish a draft and it appears here — and on /history once enabled." />
        )
      ) : (
        <div className={cn('overflow-hidden rounded-2xl border border-border bg-surface shadow-card transition-opacity', (list.isFetching || busy) && 'opacity-70')}>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[1040px] text-left text-sm">
              <thead className="border-b border-border bg-surface-hover/40 text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle">
                <tr>
                  <th scope="col" className="w-20 py-3 pl-5 pr-2">
                    Image
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Title
                  </th>
                  <th scope="col" className="w-36 px-3 py-3">
                    Category
                  </th>
                  <th scope="col" className="w-32 px-3 py-3">
                    Date
                  </th>
                  <th scope="col" className="w-28 px-3 py-3">
                    Status
                  </th>
                  <th scope="col" className="w-24 px-3 py-3">
                    Enabled
                  </th>
                  <th scope="col" className="w-24 px-3 py-3">
                    Featured
                  </th>
                  <th scope="col" className="w-32 px-3 py-3">
                    Updated
                  </th>
                  <th scope="col" className="w-16 py-3 pl-3 pr-5 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {rows.map((row) => (
                  <tr key={row.id} className="align-middle transition-colors hover:bg-surface-hover/40">
                    <td className="py-3 pl-5 pr-2">
                      <Thumb row={row} />
                    </td>
                    <td className="max-w-0 px-3 py-3">
                      <Link href={`/admin/knowledge/${row.id}/edit`} className="block truncate font-semibold text-foreground hover:text-accent">
                        {row.title}
                      </Link>
                      <p className="truncate text-xs text-muted">{row.shortDescription || <span className="italic text-subtle">No short description</span>}</p>
                    </td>
                    <td className="px-3 py-3">
                      <CategoryCell row={row} />
                    </td>
                    <td className="px-3 py-3 text-xs text-foreground-soft">{row.eventDateLabel || eventDay(row.eventDate) || <span className="text-subtle">—</span>}</td>
                    <td className="px-3 py-3">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-3 py-3">
                      <Toggle checked={row.isEnabled} disabled={busy || row.status === 'archived'} onChange={(v) => act.mutate({ kind: v ? 'enable' : 'disable', row })} label={`${row.isEnabled ? 'Disable' : 'Enable'} ${row.title}`} />
                    </td>
                    <td className="px-3 py-3">
                      <FeaturedButton row={row} disabled={busy} onToggle={() => act.mutate({ kind: row.featured ? 'unfeature' : 'feature', row })} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <p className="text-xs font-medium text-foreground-soft" title={new Date(row.updatedAt).toLocaleString()}>
                        {day(row.updatedAt)}
                      </p>
                      <p className="text-[11px] text-subtle">{formatRelativeTime(row.updatedAt)}</p>
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <DropdownMenu items={menuFor(row)} triggerLabel={`Actions for ${row.title}`} sheetTitle={row.title} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border/70 lg:hidden">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <Thumb row={row} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/knowledge/${row.id}/edit`} className="line-clamp-2 font-semibold text-foreground hover:text-accent">
                      {row.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted">
                      {row.category?.name ?? 'No category'}
                      {(row.eventDateLabel || row.eventDate) && ` · ${row.eventDateLabel || eventDay(row.eventDate)}`}
                    </p>
                  </div>
                  <DropdownMenu items={menuFor(row)} triggerLabel={`Actions for ${row.title}`} sheetTitle={row.title} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={row.status} />
                  {!row.isEnabled && <Badge variant="default">Disabled</Badge>}
                  {row.category && !row.category.isEnabled && <Badge variant="warning">Category off</Badge>}
                  {row.featured && (
                    <Badge variant="accent">
                      <Star aria-hidden className="h-3 w-3" /> Featured
                    </Badge>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[11px] text-subtle">Updated {formatRelativeTime(row.updatedAt)}</p>
                  {row.status !== 'archived' && (
                    <label className="flex items-center gap-2 text-xs font-medium text-foreground-soft">
                      {row.isEnabled ? 'Enabled' : 'Disabled'}
                      <Toggle checked={row.isEnabled} disabled={busy} onChange={(v) => act.mutate({ kind: v ? 'enable' : 'disable', row })} label={`${row.isEnabled ? 'Disable' : 'Enable'} ${row.title}`} />
                    </label>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {list.data?.meta && list.data.meta.totalPages > 1 && (
            <div className="border-t border-border px-4 pb-3">
              <Pagination meta={list.data.meta} onPageChange={setPage} numbered />
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={pending?.action === 'archive'}
        onClose={() => setPending(null)}
        onConfirm={() => pending && act.mutate({ kind: 'archive', row: pending.row }, { onSuccess: () => setPending(null) })}
        title="Archive this article?"
        description={`“${pending?.row.title ?? ''}” will be hidden from visitors and removed from Featured. You can restore it as a draft at any time.`}
        confirmLabel="Archive"
        isLoading={act.isPending}
      />
      <DangerConfirmDialog
        isOpen={pending?.action === 'delete'}
        onClose={() => setPending(null)}
        onConfirm={async () => {
          if (pending) await remove.mutateAsync(pending.row).catch(() => undefined);
        }}
        title="Delete this article permanently?"
        consequences={
          <>
            <strong className="text-foreground">“{pending?.row.title}”</strong> and everything in it — content, timeline, facts — will be removed for good.
          </>
        }
        confirmationPhrase="DELETE"
        confirmLabel="Delete permanently"
        isLoading={remove.isPending}
      />
    </div>
  );
}

const DATE_INPUT =
  'focus-ring-custom h-9 w-full rounded-xl border border-border bg-surface-elevated px-3 text-[13px] font-medium text-foreground outline-none transition focus-glow hover:border-border-strong';

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle">{label}</span>
      {children}
    </div>
  );
}

function Thumb({ row }: { row: KnowledgeArticleRow }) {
  return (
    <span className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-accent/10 text-accent">
      {row.coverImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail of an upload or licensed link
        <img src={resolveAssetUrl(row.coverImage)} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <Landmark aria-hidden className="h-5 w-5" />
      )}
    </span>
  );
}

function CategoryCell({ row }: { row: KnowledgeArticleRow }) {
  if (!row.category) return <span className="text-xs text-subtle">—</span>;
  return (
    <span className="flex flex-col gap-0.5">
      <span className="truncate text-sm text-foreground-soft">{row.category.name}</span>
      {row.category.isEnabled ? row.subCategory && <span className="truncate text-[11px] text-subtle">{row.subCategory}</span> : <span className="text-[11px] font-medium text-warning">Category disabled</span>}
    </span>
  );
}

export const StatusBadge = ({ status }: { status: KnowledgeArticleRow['status'] }) => (
  <Badge variant={status === 'published' ? 'success' : status === 'draft' ? 'warning' : 'default'}>{status === 'published' ? 'Published' : status === 'draft' ? 'Draft' : 'Archived'}</Badge>
);

function FeaturedButton({ row, disabled, onToggle }: { row: KnowledgeArticleRow; disabled: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled || row.status === 'archived'}
      aria-pressed={row.featured}
      aria-label={row.featured ? `Remove ${row.title} from Featured` : `Feature ${row.title}`}
      title={row.status === 'archived' ? 'Archived articles cannot be featured' : row.featured ? 'Featured — click to remove' : 'Mark as Featured'}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        row.featured ? 'border-warning/40 bg-warning/10 text-warning' : 'border-border text-subtle hover:border-border-strong hover:text-foreground',
      )}
    >
      <Star aria-hidden className={cn('h-4 w-4', row.featured && 'fill-current')} />
    </button>
  );
}
