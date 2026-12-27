'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArchiveRestore, CalendarDays, Eye, EyeOff, ExternalLink, FileClock, FilterX, Landmark, Library, PencilLine, Plus, SearchX, Send, Star, Type, ToggleLeft, ToggleRight, Trash2, type LucideIcon } from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi, type KnowledgeArticleRow, type KnowledgeListQuery, type KnowledgeView } from '@/lib/api/knowledge';
import { LIFECYCLE_KEY } from '@/lib/api/contentLifecycle';
import { ApiError, resolveAssetUrl } from '@/lib/api/client';
import { eventWhen } from '@/lib/knowledge/dates';
import { serverErrors } from '@/lib/knowledge/editor';
import { useToast } from '@/lib/toast/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { useDismiss } from '@/hooks/useDismiss';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { IconButton } from '@/components/ui/IconButton';
import { formatRelativeTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import { CategorySelect } from './CategorySelect';
import { KnowledgeStatCards, useKnowledgeStats, viewHref } from './KnowledgeStatCards';
import { PageTextDialog } from './PageTextDialog';
import { StatusBadge } from './StatusBadge';

const PAGE_SIZE = 20;
const VIEWS: Array<{ value: KnowledgeView; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'archived', label: 'Archived' },
];
const EMPTY_COPY: Record<KnowledgeView, [LucideIcon, string, string]> = {
  all: [Library, 'No knowledge articles yet', 'Add your first one: a war, an independence day, a scientist or a discovery.'],
  published: [Send, 'Nothing published yet', 'Published articles are listed here and shown on the public Knowledge page.'],
  draft: [PencilLine, 'No drafts', 'Articles you save without publishing wait here.'],
  disabled: [EyeOff, 'No disabled articles', 'Articles you switch off are listed here. Visitors never see them.'],
  archived: [ArchiveRestore, 'Nothing archived', 'Archived articles are kept here until you restore them.'],
};

type Action = 'publish' | 'enable' | 'disable' | 'restore' | 'trash';

/** An action's message, with the first field that stopped it ("… — Write the description"). */
function errorText(err: unknown): string {
  const message = err instanceof Error && err.message ? err.message : 'Something went wrong';
  const field = err instanceof ApiError ? Object.values(serverErrors(err.details))[0] : undefined;
  return field ? `${message} — ${field}` : message;
}

/**
 * Admin → Knowledge Hub → Knowledge Articles: one list with tabs (All | Published | Drafts | Disabled |
 * Archived, kept in the address as ?view=), search, category, date and status filters; a table on wide
 * screens and cards on smaller ones. Deleting moves an article to the admin panel's Trash.
 * `drafts`: the Drafts page, the same list with the Knowledge Hub's drafts only.
 */
export function KnowledgeList({ drafts = false }: { drafts?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const requested = useSearchParams().get('view');
  const view = drafts ? 'draft' : (VIEWS.find((v) => v.value === requested)?.value ?? 'all');
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 350);
  const [category, setCategory] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [paging, setPaging] = useState({ view, page: 1 });
  const [editingPage, setEditingPage] = useState(false);
  const [deleting, setDeleting] = useState<KnowledgeArticleRow | null>(null);
  // Another tab starts again at its first page.
  const page = paging.view === view ? paging.page : 1;
  const setPage = (next: number) => setPaging({ view, page: next });

  const counts = useKnowledgeStats().data;
  const countOf: Record<KnowledgeView, number | undefined> = { all: counts?.total, published: counts?.published, draft: counts?.drafts, disabled: counts?.disabled, archived: counts?.archived };

  const params: KnowledgeListQuery = { q, view, category: category || undefined, enabled: 'any', featured: 'any', dateField: 'eventDate', from: range.from || undefined, to: range.to || undefined, sort: 'recent', page, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: [...KNOWLEDGE_KEY, 'list', params],
    queryFn: ({ signal }) => knowledgeApi.list(params, signal),
    placeholderData: (prev) => prev,
  });
  const rows = list.data?.data ?? [];
  // Removing the last row of a later page leaves that page empty: step back to the last one that exists.
  const lastPage = Math.max(1, list.data?.meta?.totalPages ?? 1);
  if (list.data?.meta && !list.isFetching && page > lastPage) setPage(lastPage);
  const filtered = Boolean(q || category || range.from || range.to);
  const clear = () => {
    setSearch('');
    setCategory('');
    setRange({ from: '', to: '' });
    setPage(1);
  };

  const act = useMutation({
    mutationFn: async ({ action, row }: { action: Action; row: KnowledgeArticleRow }): Promise<string | undefined> => {
      switch (action) {
        case 'publish':
          return (await knowledgeApi.publish(row.id)).message;
        case 'enable':
        case 'disable':
          return (await knowledgeApi.setEnabled(row.id, action === 'enable')).message;
        case 'restore':
          return (await knowledgeApi.restore(row.id)).message;
        case 'trash':
          await knowledgeApi.trash(row.id, row.status === 'archived');
          return 'Moved to Trash. You can restore it from Trash / Deleted.';
      }
    },
    onSuccess: (message) => message && toast.success(message),
    onError: (err) => toast.error(errorText(err)),
    onSettled: () => {
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: KNOWLEDGE_KEY, predicate: (x) => x.queryKey[2] !== 'image-suggestions' });
      void queryClient.invalidateQueries({ queryKey: LIFECYCLE_KEY });
    },
  });
  const actions = (row: KnowledgeArticleRow) => <RowActions row={row} busy={act.isPending} onAction={(action) => (action === 'trash' ? setDeleting(row) : act.mutate({ action, row }))} />;

  const [EmptyIcon, emptyTitle, emptyText] = EMPTY_COPY[view];
  const addNew = (
    <Link href="/admin/knowledge/new" className="btn-primary inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-accent-foreground">
      <Plus aria-hidden className="h-4 w-4" />
      Add New Knowledge
    </Link>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        icon={drafts ? FileClock : Library}
        eyebrow="Knowledge Hub"
        title={drafts ? 'Drafts' : 'Knowledge Articles'}
        description={drafts ? 'Knowledge Hub articles saved as drafts. Only administrators see them until you publish.' : 'Create and manage historical events, discoveries, people and important knowledge.'}
        actions={
          <>
            <Link href="/knowledge" target="_blank" className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-foreground-soft hover:bg-surface-hover hover:text-foreground">
              <ExternalLink aria-hidden className="h-4 w-4" />
              Public page
            </Link>
            {!drafts && (
              <button type="button" onClick={() => setEditingPage(true)} className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-foreground-soft hover:bg-surface-hover hover:text-foreground">
                <Type aria-hidden className="h-4 w-4" />
                Page text
              </button>
            )}
            {addNew}
          </>
        }
      />

      <PageTextDialog isOpen={editingPage} onClose={() => setEditingPage(false)} />

      {!drafts && <KnowledgeStatCards active={view} />}

      {!drafts && (
      <nav aria-label="Article tabs" className="app-no-scrollbar flex max-w-full gap-1 overflow-x-auto border-b border-border">
        {VIEWS.map((t) => (
          <Link
            key={t.value}
            href={viewHref(t.value)}
            scroll={false}
            aria-current={t.value === view ? 'page' : undefined}
            className={cn('-mb-px flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3.5 text-sm font-medium transition-colors', t.value === view ? 'border-accent! text-foreground' : 'border-transparent! text-muted hover:text-foreground')}
          >
            {t.label} {countOf[t.value] !== undefined && <span className="text-xs tabular-nums text-subtle">({countOf[t.value]})</span>}
          </Link>
        ))}
      </nav>
      )}

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchInput value={search} onChange={(v) => (setSearch(v), setPage(1))} placeholder="Search title, description or category…" className="sm:max-w-none! lg:flex-1" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex">
          <CategorySelect value={category} onChange={(v) => (setCategory(v), setPage(1))} allLabel="All categories" className="col-span-2 h-10 sm:col-span-1 lg:w-52" />
          <DateFilter value={range} onChange={(v) => (setRange(v), setPage(1))} />
          {!drafts && (
          <Select
            aria-label="Status"
            value={view}
            onChange={(e) => router.replace(viewHref(e.target.value as KnowledgeView), { scroll: false })}
            options={VIEWS.map((v) => ({ value: v.value, label: v.value === 'all' ? 'All statuses' : v.value === 'draft' ? 'Draft' : v.label }))}
            className="h-10 lg:w-36"
          />
          )}
        </div>
        {filtered && (
          <button type="button" onClick={clear} className="inline-flex h-10 items-center gap-1.5 self-start rounded-xl px-2 text-sm font-medium text-accent-2 hover:underline">
            <FilterX aria-hidden className="h-4 w-4" /> Clear
          </button>
        )}
      </div>

      {list.isError && !list.data ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} subject="articles" />
      ) : list.isLoading ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-12 w-16 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3 rounded" />
                <Skeleton className="h-3 w-1/3 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : !rows.length ? (
        filtered ? (
          <EmptyState icon={SearchX} title="Nothing matches" description="Try another search, or clear the filters." />
        ) : (
          <EmptyState icon={EmptyIcon} title={emptyTitle} description={emptyText} action={view === 'all' || view === 'draft' ? addNew : undefined} />
        )
      ) : (
        <div className={cn('rounded-2xl border border-border bg-surface shadow-card transition-opacity', (list.isPlaceholderData || act.isPending) && 'opacity-60')}>
          <table className="hidden w-full table-fixed text-left text-sm xl:table">
            <thead className="border-b border-border text-xs font-medium text-muted">
              <tr>
                <th scope="col" className="w-24 py-3 pl-5">Image</th>
                <th scope="col" className="px-3 py-3">Title</th>
                <th scope="col" className="w-40 px-3 py-3">Category</th>
                <th scope="col" className="w-44 px-3 py-3">Date</th>
                <th scope="col" className="w-28 px-3 py-3">Status</th>
                <th scope="col" className="w-28 px-3 py-3">Updated</th>
                <th scope="col" className="w-44 py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-surface-hover/40">
                  <td className="py-3 pl-5">
                    <Thumb row={row} />
                  </td>
                  <td className="px-3 py-3">
                    <Title row={row} />
                    <p className="truncate text-xs text-muted">{row.shortDescription || 'No description yet'}</p>
                  </td>
                  <td className="px-3 py-3">
                    <Category row={row} />
                  </td>
                  <td className="px-3 py-3 text-[13px] leading-snug text-foreground-soft">{eventWhen(row) || <span className="text-subtle">No date</span>}</td>
                  <td className="px-3 py-3">
                    <StatusBadge status={row.status} isEnabled={row.isEnabled} />
                  </td>
                  <td className="px-3 py-3 text-[13px] text-muted" title={new Date(row.updatedAt).toLocaleString()}>
                    {formatRelativeTime(row.updatedAt)}
                  </td>
                  <td className="py-3 pl-3 pr-4">{actions(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="divide-y divide-border/70 xl:hidden">
            {rows.map((row) => (
              <li key={row.id} className="p-4">
                <div className="flex items-start gap-3">
                  <Thumb row={row} />
                  <div className="min-w-0 flex-1">
                    <Title row={row} wrap />
                    <p className="mt-0.5 text-xs text-muted">{[row.category?.name, eventWhen(row)].filter(Boolean).join(' · ')}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-subtle">
                    <StatusBadge status={row.status} isEnabled={row.isEnabled} />
                    {formatRelativeTime(row.updatedAt)}
                  </div>
                  {actions(row)}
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
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && act.mutate({ action: 'trash', row: deleting })}
        title="Delete this knowledge article?"
        description="This action will move the article to Trash."
        confirmLabel="Move to Trash"
        isLoading={act.isPending}
      />
    </div>
  );
}

/** Draft: Edit | Publish | Delete. Archived: Restore | Delete. Otherwise: View | Edit | Enable/Disable | Delete. */
function RowActions({ row, busy, onAction }: { row: KnowledgeArticleRow; busy: boolean; onAction: (a: Action) => void }) {
  const button = (action: Action, label: string, Icon: LucideIcon, className?: string) => (
    <IconButton label={label} aria-label={`${label}: ${row.title}`} disabled={busy} onClick={() => onAction(action)} className={className}>
      <Icon aria-hidden className="h-[18px] w-[18px]" />
    </IconButton>
  );
  return (
    <div className="flex justify-end gap-0.5">
      {row.status === 'archived' && button('restore', 'Restore', ArchiveRestore)}
      {row.status === 'published' && <IconLink href={`/admin/knowledge/${row.id}/preview`} label="View" title={row.title} icon={Eye} />}
      {row.status !== 'archived' && <IconLink href={`/admin/knowledge/${row.id}/edit`} label="Edit" title={row.title} icon={PencilLine} />}
      {row.status === 'draft' && button('publish', 'Publish', Send)}
      {/* A draft that was switched off can be switched on again here too. */}
      {row.status !== 'archived' && !row.isEnabled && button('enable', 'Enable', ToggleLeft)}
      {row.status === 'published' && row.isEnabled && button('disable', 'Disable', ToggleRight, 'text-success')}
      {button('trash', 'Delete', Trash2, 'hover:text-danger')}
    </div>
  );
}

function IconLink({ href, label, title, icon: Icon }: { href: string; label: string; title: string; icon: LucideIcon }) {
  return (
    <Link href={href} aria-label={`${label}: ${title}`} data-tooltip={label} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition duration-150 hover:bg-surface-hover hover:text-foreground lg:h-9 lg:w-9">
      <Icon aria-hidden className="h-[18px] w-[18px]" />
    </Link>
  );
}

/** An optional range for when it happened (an event that went on for years matches any of them). */
function DateFilter({ value, onChange }: { value: { from: string; to: string }; onChange: (v: { from: string; to: string }) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const active = Boolean(value.from || value.to);
  const field = 'mt-1 h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus-glow';
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn('focus-ring-custom inline-flex h-10 w-full items-center gap-2 rounded-xl border bg-surface-elevated px-3 text-[13px] font-medium outline-none focus-glow lg:w-auto', active ? 'border-accent/60! text-foreground' : 'border-border text-foreground hover:border-border-strong')}
      >
        <CalendarDays aria-hidden className="h-4 w-4 text-muted" />
        <span className="truncate">{active ? `${value.from.slice(0, 4) || '…'} – ${value.to.slice(0, 4) || '…'}` : 'Any date'}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Filter by date" className="absolute left-0 top-full z-50 mt-1.5 w-64 space-y-3 rounded-xl border border-border-strong bg-surface-elevated p-4 shadow-pop lg:left-auto lg:right-0">
          <label className="block text-xs font-medium text-muted">
            Happened from
            <input type="date" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} className={field} />
          </label>
          <label className="block text-xs font-medium text-muted">
            Until
            <input type="date" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} className={field} />
          </label>
          {active && (
            <button type="button" onClick={() => onChange({ from: '', to: '' })} className="text-xs font-medium text-accent-2 hover:underline">
              Any date
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Title({ row, wrap }: { row: KnowledgeArticleRow; wrap?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <Link href={`/admin/knowledge/${row.id}/${row.status === 'archived' ? 'preview' : 'edit'}`} className={cn('font-semibold text-foreground hover:text-accent', wrap ? 'line-clamp-2' : 'truncate')}>
        {row.title}
      </Link>
      {row.featured && <Star aria-label="Featured" className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" />}
    </span>
  );
}

function Category({ row }: { row: KnowledgeArticleRow }) {
  if (!row.category) return <span className="text-subtle">—</span>;
  return (
    <>
      <span className="block truncate text-foreground-soft">{row.category.name}</span>
      {!row.category.isEnabled && <span className="text-xs font-medium text-warning">Category disabled</span>}
    </>
  );
}

function Thumb({ row }: { row: KnowledgeArticleRow }) {
  return (
    <span className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-hover text-subtle">
      {row.coverImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail of an upload or licensed link
        <img src={resolveAssetUrl(row.coverImage)} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <Landmark aria-hidden className="h-5 w-5" />
      )}
    </span>
  );
}
