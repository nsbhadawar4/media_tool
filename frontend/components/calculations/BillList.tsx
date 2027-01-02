'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, CalendarRange, ClipboardCopy, Copy, Eye, Pencil, ReceiptText, RotateCcw, Trash2, Upload } from 'lucide-react';
import { BillDates } from './BillDates';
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
import { CALCULATIONS_KEY, calculationsApi, type CalculationPeriod, type CalculationSummary, type CalculationView } from '@/lib/api/calculations';
import { billText, copyText } from '@/lib/calculations/copy';
import { PERIODS, STATUS, formatMoney, itemsLabel } from '@/lib/calculations/format';
import { BILLS_PATH, UPLOAD_PATH, billPath } from '@/lib/calculations/paths';
import { cn } from '@/utils/cn';
import { useToast } from '@/lib/toast/ToastContext';

const BILL_VIEWS = [
  { value: 'all', label: 'All bills' },
  { value: 'draft', label: 'Not finished' },
  { value: 'archived', label: 'Archive' },
] as const;

const EMPTY: Record<CalculationView, [string, string]> = {
  all: ['No bills yet', 'Press “Upload Bill” to add your first bill. It will be kept here.'],
  draft: ['Nothing left to finish', 'Bills you haven’t saved yet are shown here.'],
  completed: ['No saved lists yet', 'Open a bill from Uploaded Bills and press “Save List”. It will be kept here.'],
  archived: ['The archive is empty', 'Old bills you move to the archive are kept here.'],
  trash: ['No deleted bills', 'When you delete a bill it waits here, so you can bring it back.'],
};

const linkButton = 'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition hover:border-accent! hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50';

/**
 * One of the bill pages: every bill (uploaded or written), the saved lists, or the deleted ones.
 * Searched, filtered by time and paged by the server.
 */
export function BillList({ kind }: { kind: 'bills' | 'saved' | 'trash' }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [billView, setBillView] = useState<(typeof BILL_VIEWS)[number]['value']>('all');
  const [period, setPeriod] = useState<CalculationPeriod>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [asking, setAsking] = useState<{ bill: CalculationSummary; forever: boolean } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const term = useDebounce(search.trim(), 350);
  const view: CalculationView = kind === 'bills' ? billView : kind === 'saved' ? 'completed' : 'trash';

  const query = useQuery({
    queryKey: [...CALCULATIONS_KEY, 'list', view, period, term, page],
    queryFn: ({ signal }) => calculationsApi.list({ view, period, search: term || undefined, page }, signal),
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

  const copyList = async (c: CalculationSummary) => {
    try {
      await copyText(billText((await calculationsApi.get(c.id)).data));
      toast.success('List copied. Now paste it anywhere.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    }
  };

  const more = (c: CalculationSummary): DropdownMenuItem[] => {
    const icon = 'h-4 w-4';
    return [
      ...(c.status === 'processing' ? [] : [{ label: 'Copy list', icon: <ClipboardCopy className={icon} />, onClick: () => void copyList(c) }]),
      ...(c.status === 'processing' ? [] : [{ label: 'Duplicate bill', icon: <Copy className={icon} />, onClick: () => void run(() => calculationsApi.duplicate(c.id), 'A copy was made. It is in Uploaded Bills.') }]),
      ...(c.status === 'archived'
        ? [{ label: 'Move out of archive', icon: <ArchiveRestore className={icon} />, onClick: () => void run(() => calculationsApi.unarchive(c.id), 'Moved back to your bills.') }]
        : c.status === 'processing'
          ? []
          : [{ label: 'Move to archive', icon: <Archive className={icon} />, onClick: () => void run(() => calculationsApi.archive(c.id), 'Moved to the archive. You will find it in Uploaded Bills, under Archive.') }]),
      { label: 'Delete', icon: <Trash2 className={icon} />, danger: true, divider: true, onClick: () => setAsking({ bill: c, forever: false }) },
    ];
  };

  const filtered = Boolean(term) || period !== 'all';
  const [emptyTitle, emptyText] = EMPTY[view];
  return (
    <section aria-label="Bills">
      <div className="space-y-4 rounded-2xl border border-border bg-surface p-4">
        {kind !== 'trash' && (
          <div>
            <p id="bill-period" className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <CalendarRange aria-hidden className="h-4 w-4 text-accent-2" />
              Show bills from
            </p>
            <div role="group" aria-labelledby="bill-period" className="mt-2 flex flex-wrap gap-2">
              {PERIODS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={period === p.value}
                  onClick={() => {
                    setPeriod(p.value);
                    setPage(1);
                  }}
                  className={cn(
                    'min-h-10 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                    period === p.value ? 'border-[#266569]! bg-[#266569] text-white' : 'border-border bg-surface text-foreground-soft hover:border-accent! hover:text-foreground',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {kind === 'bills' && (
            <Tabs
              aria-label="Which bills"
              tabs={BILL_VIEWS}
              value={billView}
              onChange={(next) => {
                setBillView(next);
                setPage(1);
              }}
            />
          )}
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
      </div>

      <div className="mt-5">
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} subject="your bills" />
        ) : query.isPending ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-56 rounded-2xl" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title={filtered ? 'Nothing found' : emptyTitle}
            description={filtered ? 'Try a longer time, or another name.' : emptyText}
            action={
              filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setPeriod('all');
                    setPage(1);
                  }}
                >
                  Show everything
                </Button>
              ) : kind === 'trash' ? undefined : (
                <Link href={kind === 'saved' ? BILLS_PATH : UPLOAD_PATH} className={cn(linkButton, 'flex-none')}>
                  {kind === 'saved' ? <ReceiptText aria-hidden className="h-4 w-4" /> : <Upload aria-hidden className="h-4 w-4" />}
                  {kind === 'saved' ? 'Go to Uploaded Bills' : 'Upload Bill'}
                </Link>
              )
            }
          />
        ) : (
          <>
            {meta && (
              <p role="status" className="mb-3 text-sm text-muted">
                {meta.total} {kind === 'saved' ? (meta.total === 1 ? 'list' : 'lists') : meta.total === 1 ? 'bill' : 'bills'}
              </p>
            )}
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((c) => (
                // Not a link as a whole: only its buttons do something, and each says what.
                <li key={c.id} className="flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="break-words text-base font-semibold text-foreground">{c.title}</h2>
                      <p className="mt-0.5 break-words text-sm text-muted">
                        {c.buyerName && <span className="font-medium text-foreground-soft">Buyer: {c.buyerName} · </span>}
                        {itemsLabel(c.itemCount)}
                      </p>
                    </div>
                    {!c.trashedAt && (
                      <div className="-mr-2 -mt-1 shrink-0">
                        <DropdownMenu items={more(c)} triggerLabel={`More for ${c.title}`} sheetTitle={c.title} width={210} />
                      </div>
                    )}
                  </div>
                  <div className="mt-3">
                    <BillDates calc={c} />
                  </div>
                  <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                    <p className="min-w-0 break-all text-2xl font-semibold tabular-nums text-foreground">{c.grandTotalMinor === null ? '—' : formatMoney(c.grandTotalMinor, c.currency)}</p>
                    <Badge variant={STATUS[c.status].variant}>{STATUS[c.status].label}</Badge>
                  </div>
                  <div className="mt-4 flex gap-2 border-t border-border pt-4">
                    {c.trashedAt ? (
                      <>
                        <Button variant="secondary" className="min-h-11 flex-1" onClick={() => void run(() => calculationsApi.restore(c.id), 'Brought back. You will find it where it was.')}>
                          <RotateCcw aria-hidden className="h-4 w-4" />
                          Bring back
                        </Button>
                        <Button variant="danger" className="min-h-11 flex-1" onClick={() => setAsking({ bill: c, forever: true })}>
                          <Trash2 aria-hidden className="h-4 w-4" />
                          Delete forever
                        </Button>
                      </>
                    ) : (
                      <>
                        <Link href={billPath(c.id)} aria-label={`View ${c.title}`} className={linkButton}>
                          <Eye aria-hidden className="h-4 w-4" />
                          View
                        </Link>
                        {c.status !== 'processing' && c.status !== 'archived' && (
                          <Link href={billPath(c.id, true)} aria-label={`Edit ${c.title}`} className={linkButton}>
                            <Pencil aria-hidden className="h-4 w-4" />
                            Edit
                          </Link>
                        )}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {meta && !query.isError && <Pagination meta={meta} onPageChange={setPage} />}
      </div>

      <ConfirmDialog
        isOpen={asking !== null}
        onClose={() => setAsking(null)}
        onConfirm={() => {
          if (!asking) return;
          const { bill, forever } = asking;
          setIsDeleting(true);
          void run(() => (forever ? calculationsApi.deleteForever(bill.id) : calculationsApi.trash(bill.id)), forever ? 'Deleted forever.' : 'Moved to Deleted Bills. You can bring it back from there.').finally(() => {
            setIsDeleting(false);
            setAsking(null);
          });
        }}
        title={asking?.forever ? 'Delete forever?' : 'Delete this bill?'}
        description={asking?.forever ? `“${asking.bill.title}” and its photo will be gone. You can’t bring them back.` : `“${asking?.bill.title ?? ''}” will move to Deleted Bills. You can bring it back any time.`}
        confirmLabel={asking?.forever ? 'Delete forever' : 'Delete'}
        isLoading={isDeleting}
      />
    </section>
  );
}
