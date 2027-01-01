'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Calculator, Copy, FolderOpen, RotateCcw, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DropdownMenu, type DropdownMenuItem } from '@/components/ui/DropdownMenu';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tabs } from '@/components/ui/Tabs';
import { useDebounce } from '@/hooks/useDebounce';
import { CALCULATIONS_KEY, calculationsApi, type CalculationSummary, type CalculationView } from '@/lib/api/calculations';
import { STATUS, dayLabel, formatMoney, itemsLabel } from '@/lib/calculations/format';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { useToast } from '@/lib/toast/ToastContext';

const VIEWS = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Not finished' },
  { value: 'completed', label: 'Saved' },
  { value: 'archived', label: 'Archive' },
  { value: 'trash', label: 'Trash' },
] as const;

const EMPTY: Record<CalculationView, [string, string]> = {
  all: ['No calculations yet', 'Upload your first bill above. It will be kept here for you.'],
  draft: ['Nothing left to finish', 'Calculations you haven’t saved yet are shown here.'],
  completed: ['Nothing saved yet', 'Open a calculation and press Save Calculation to keep it here.'],
  archived: ['The archive is empty', 'Move old calculations here to keep your list short.'],
  trash: ['Trash is empty', 'Deleted calculations wait here, so you can bring them back.'],
};

/** "My Calculations": everything this user has, searched and paged by the server. */
export function CalculationList() {
  const router = useNavigationRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [view, setView] = useState<CalculationView>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [forDeletion, setForDeletion] = useState<CalculationSummary | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const term = useDebounce(search.trim(), 350);

  const query = useQuery({
    queryKey: [...CALCULATIONS_KEY, 'list', view, term, page],
    queryFn: ({ signal }) => calculationsApi.list({ view, search: term || undefined, page }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.data.some((c) => c.status === 'processing') ? 3000 : false),
  });
  const rows = query.data?.data ?? [];
  const meta = query.data?.meta;

  const run = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      toast.success(done);
      // The last one on a page leaves it empty.
      if (rows.length === 1 && page > 1) setPage(page - 1);
      await queryClient.invalidateQueries({ queryKey: CALCULATIONS_KEY });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    }
  };

  const actions = (c: CalculationSummary): DropdownMenuItem[] => {
    const icon = 'h-4 w-4';
    if (c.trashedAt) {
      return [
        { label: 'Restore', icon: <RotateCcw className={icon} />, onClick: () => void run(() => calculationsApi.restore(c.id), 'Calculation restored.') },
        { label: 'Delete forever', icon: <Trash2 className={icon} />, danger: true, divider: true, onClick: () => setForDeletion(c) },
      ];
    }
    return [
      { label: 'Open', icon: <FolderOpen className={icon} />, onClick: () => router.push(`/calculations/${c.id}`) },
      ...(c.status === 'processing' ? [] : [{ label: 'Duplicate', icon: <Copy className={icon} />, onClick: () => void run(() => calculationsApi.duplicate(c.id), 'A copy was made.') }]),
      ...(c.status === 'archived'
        ? [{ label: 'Move out of archive', icon: <ArchiveRestore className={icon} />, onClick: () => void run(() => calculationsApi.unarchive(c.id), 'Moved back to your calculations.') }]
        : c.status === 'processing'
          ? []
          : [{ label: 'Archive', icon: <Archive className={icon} />, onClick: () => void run(() => calculationsApi.archive(c.id), 'Moved to the archive.') }]),
      { label: 'Delete', icon: <Trash2 className={icon} />, danger: true, divider: true, onClick: () => void run(() => calculationsApi.trash(c.id), 'Moved to Trash. You can bring it back from there.') },
    ];
  };

  const [emptyTitle, emptyText] = EMPTY[view];
  return (
    <section aria-labelledby="my-calculations">
      <h2 id="my-calculations" className="brand-title text-xl text-foreground">
        My Calculations
      </h2>
      <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          aria-label="Which calculations"
          tabs={VIEWS}
          value={view}
          onChange={(next) => {
            setView(next);
            setPage(1);
          }}
        />
        <SearchInput
          value={search}
          onChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
          placeholder="Search by name, item or date"
          className="lg:max-w-sm"
        />
      </div>

      <div className="mt-4">
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} subject="your calculations" />
        ) : query.isPending ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-32 rounded-2xl" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={Calculator} title={term ? 'Nothing found' : emptyTitle} description={term ? `No calculation matches “${term}”. Try an item name, a shop or a month.` : emptyText} />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((c) => (
              <li key={c.id} className="relative flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent!">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-foreground">
                      {c.trashedAt ? (
                        c.title
                      ) : (
                        // The whole card opens it; the menu sits above.
                        <Link href={`/calculations/${c.id}`} className="after:absolute after:inset-0 after:rounded-2xl">
                          {c.title}
                        </Link>
                      )}
                    </h3>
                    <p className="mt-0.5 text-sm text-muted">
                      {itemsLabel(c.itemCount)} · {dayLabel(c.updatedAt)}
                    </p>
                  </div>
                  <div className="relative z-10 -mr-2 -mt-1 shrink-0">
                    <DropdownMenu items={actions(c)} triggerLabel={`Actions for ${c.title}`} sheetTitle={c.title} width={200} />
                  </div>
                </div>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <p className="text-2xl font-semibold tabular-nums text-foreground">{c.grandTotalMinor === null ? '—' : formatMoney(c.grandTotalMinor, c.currency)}</p>
                  <Badge variant={STATUS[c.status].variant}>{STATUS[c.status].label}</Badge>
                </div>
                {c.trashedAt && (
                  <Button variant="secondary" className="mt-4 w-full" onClick={() => void run(() => calculationsApi.restore(c.id), 'Calculation restored.')}>
                    <RotateCcw aria-hidden className="h-4 w-4" />
                    Restore
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {meta && !query.isError && <Pagination meta={meta} onPageChange={setPage} />}
      </div>

      <ConfirmDialog
        isOpen={forDeletion !== null}
        onClose={() => setForDeletion(null)}
        onConfirm={() => {
          if (!forDeletion) return;
          setIsDeleting(true);
          void run(() => calculationsApi.deleteForever(forDeletion.id), 'Deleted forever.').finally(() => {
            setIsDeleting(false);
            setForDeletion(null);
          });
        }}
        title="Delete forever?"
        description={`“${forDeletion?.title ?? ''}” and its photo will be gone. You can’t bring them back.`}
        confirmLabel="Delete forever"
        isLoading={isDeleting}
      />
    </section>
  );
}
