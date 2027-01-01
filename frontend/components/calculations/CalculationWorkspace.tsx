'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Archive, ArchiveRestore, ArrowLeft, Copy, Pencil, RefreshCw, RotateCcw, Save, Trash2, TriangleAlert } from 'lucide-react';
import { BillPhoto } from './BillPhoto';
import { BillPicker } from './BillPicker';
import { ItemList } from './ItemList';
import { ReadingProgress } from './ReadingProgress';
import { SummaryCard } from './SummaryCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DropdownMenu } from '@/components/ui/DropdownMenu';
import { ErrorState } from '@/components/ui/ErrorState';
import { RenameModal } from '@/components/ui/RenameModal';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { calculationsApi, type Calculation } from '@/lib/api/calculations';
import { ApiError } from '@/lib/api/client';
import { STATUS, formatMoney } from '@/lib/calculations/format';
import { prepareBill } from '@/lib/calculations/photo';
import { useCalculation } from '@/lib/calculations/useCalculation';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { useToast } from '@/lib/toast/ToastContext';

/** One calculation: its bill being read, then its items to check and correct, the total, and saving. */
export function CalculationWorkspace({ id }: { id: string }) {
  const router = useNavigationRouter();
  const toast = useToast();
  const { query, change, busy } = useCalculation(id);
  const [isRenaming, setIsRenaming] = useState(false);
  const [asksToSave, setAsksToSave] = useState(false);
  /** "Enter Items Manually" after a bill that couldn't be read. */
  const [byHand, setByHand] = useState(false);
  const calc = query.data;

  const back = (
    <Link href="/calculations" className="inline-flex min-h-11 items-center gap-2 text-[15px] font-medium text-muted transition hover:text-foreground">
      <ArrowLeft aria-hidden className="h-4 w-4" />
      My Calculations
    </Link>
  );
  if (query.isPending) return <FullPageSpinner label="Loading your calculation…" />;
  if (query.isError && !calc) {
    return (
      <div className="space-y-4">
        {back}
        <ErrorState error={query.error} onRetry={query.error instanceof ApiError && query.error.status === 404 ? undefined : () => void query.refetch()} subject="this calculation" />
      </div>
    );
  }
  if (!calc) return null;

  const isReading = calc.status === 'processing';
  const readOnly = calc.status === 'archived' || calc.trashedAt !== null;
  const failed = !readOnly && calc.processing?.step === 'failed' && calc.items.length === 0 && !byHand;

  const save = async (confirm: boolean) => {
    // Something uncertain is saved only after a clear yes; the server asks the same.
    const uncertain = calc.totals && (calc.totals.toCheck > 0 || calc.totals.receipt === 'mismatch') && calc.totals.missing === 0;
    if (uncertain && !confirm) return setAsksToSave(true);
    const saved = await change(() => calculationsApi.complete(id, confirm));
    setAsksToSave(false);
    if (saved) toast.success('Calculation saved.');
  };
  const leave = async (work: Parameters<typeof change>[0], message: string) => {
    if (!(await change(work))) return;
    toast.success(message);
    router.push('/calculations');
  };
  const attach = (file: File) => {
    setByHand(false);
    void change(async () => calculationsApi.attachBill(id, await prepareBill(file)));
  };

  const icon = 'h-4 w-4';
  const menu = [
    { label: 'Change name', icon: <Pencil className={icon} />, onClick: () => setIsRenaming(true) },
    {
      label: 'Duplicate',
      icon: <Copy className={icon} />,
      onClick: () =>
        void calculationsApi.duplicate(id).then(
          ({ data }) => {
            toast.success('A copy was made.');
            router.push(`/calculations/${data.id}`);
          },
          (err: unknown) => toast.error(err instanceof Error ? err.message : 'Something went wrong. Please try again.'),
        ),
    },
    { label: 'Archive', icon: <Archive className={icon} />, onClick: () => void leave(() => calculationsApi.archive(id), 'Moved to the archive.') },
    { label: 'Delete', icon: <Trash2 className={icon} />, danger: true, divider: true, onClick: () => void leave(() => calculationsApi.trash(id), 'Moved to Trash. You can bring it back from there.') },
  ];

  return (
    <div className="space-y-5">
      <div>
        {back}
        <div className="mt-1 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="brand-title break-words text-[26px] leading-tight text-foreground sm:text-[32px]">{calc.title}</h1>
            <div className="mt-2">
              <Badge variant={STATUS[calc.status].variant}>{STATUS[calc.status].label}</Badge>
            </div>
          </div>
          {!readOnly && !isReading && <DropdownMenu items={menu} triggerLabel="More actions for this calculation" sheetTitle={calc.title} width={190} />}
        </div>
      </div>

      {readOnly && (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-hover/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[15px] text-foreground-soft">{calc.trashedAt ? 'This calculation is in Trash. Restore it to make changes.' : 'This calculation is archived. Move it back to make changes.'}</p>
          <Button variant="secondary" disabled={busy} onClick={() => void change(() => (calc.trashedAt ? calculationsApi.restore(id) : calculationsApi.unarchive(id)))}>
            {calc.trashedAt ? <RotateCcw aria-hidden className={icon} /> : <ArchiveRestore aria-hidden className={icon} />}
            {calc.trashedAt ? 'Restore' : 'Move out of archive'}
          </Button>
        </div>
      )}

      {isReading ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ReadingProgress calc={calc} />
          <BillPhoto calc={calc} />
        </div>
      ) : failed ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ReadingFailed calc={calc} busy={busy} onPhoto={attach} onRetry={() => void change(() => calculationsApi.readAgain(id))} onManual={() => setByHand(true)} />
          <BillPhoto calc={calc} />
        </div>
      ) : (
        <>
          {!readOnly && calc.totals && calc.file && calc.totals.missing + calc.totals.toCheck > 0 && (
            <div role="status" className="flex items-start gap-3 rounded-2xl bg-warning/10 px-5 py-4">
              <TriangleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
              <p className="text-[15px] text-foreground-soft">
                <span className="font-semibold text-foreground">Please check your items.</span>{' '}
                {calc.totals.missing > 0 ? 'We couldn’t clearly read some parts of the bill. Fill them in yourself, or upload a clearer photo.' : 'Look at the marked items and compare them with your bill. All other numbers were read the same twice.'}
              </p>
            </div>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
            {/* The list starts with its form open once "Enter Items Manually" is pressed. */}
            <ItemList key={byHand ? 'by-hand' : 'items'} calc={calc} change={change} busy={busy} readOnly={readOnly} startOpen={byHand || !calc.file} />
            <div className="space-y-5 lg:sticky lg:top-0">
              <SummaryCard calc={calc} busy={busy} readOnly={readOnly} onDetails={async (input) => (await change(() => calculationsApi.update(id, input))) !== null} onSave={() => void save(false)} />
              <BillPhoto calc={calc} />
              {!readOnly && calc.file && (
                <div className="flex justify-center">
                  <NewPhoto busy={busy} onPick={attach} />
                </div>
              )}
            </div>
          </div>
          {/* Sits on the tab bar: the page's own bottom padding is the tab bar plus 1.5rem. */}
          {!readOnly && calc.totals && calc.items.length > 0 && (
            <div className="sticky -bottom-6 z-20 -mx-4 flex items-center justify-between gap-3 border-t border-border bg-surface px-4 py-3 sm:-mx-6 sm:px-6 lg:hidden">
              <div className="min-w-0">
                <p className="text-[13px] text-muted">{calc.totals.missing ? 'Total so far' : 'Total'}</p>
                <p className="truncate text-2xl font-semibold tabular-nums text-foreground">{formatMoney(calc.totals.grandTotalMinor, calc.currency)}</p>
              </div>
              <Button className="min-h-12 shrink-0 px-5!" onClick={() => void save(false)} isLoading={busy} disabled={calc.status === 'completed'}>
                {!busy && <Save aria-hidden className="h-5 w-5" />}
                {calc.status === 'completed' ? 'Saved' : 'Save Calculation'}
              </Button>
            </div>
          )}
        </>
      )}

      {isRenaming && (
        <RenameModal
          isOpen
          onClose={() => setIsRenaming(false)}
          title="Change name"
          initialValue={calc.title}
          onSubmit={async (title) => {
            await change(() => calculationsApi.update(id, { title: title.slice(0, 100) }));
          }}
        />
      )}
      <ConfirmDialog
        isOpen={asksToSave}
        onClose={() => setAsksToSave(false)}
        onConfirm={() => void save(true)}
        isDangerous={false}
        title="Save without checking?"
        description={
          calc.totals?.receipt === 'mismatch'
            ? 'The item total doesn’t match the bill total. Please review the items, or save it as it is.'
            : 'Some items are marked “Please check”. Please compare them with your bill, or save it as it is.'
        }
        confirmLabel="Save anyway"
        isLoading={busy}
      />
    </div>
  );
}

const FAILURE: Record<'unreadable' | 'busy' | 'failed' | 'unavailable', { title: string; text: string }> = {
  unreadable: { title: 'Sorry, we couldn’t read this bill clearly', text: 'Please upload a clearer photo, or enter the items yourself. Good light and a flat bill help.' },
  busy: { title: 'Bill reading is busy right now', text: 'Your photo is saved. Please try again in a minute, or enter the items yourself.' },
  failed: { title: 'We couldn’t process this bill', text: 'Your photo is saved. Please try again, or enter the items yourself.' },
  unavailable: { title: 'Bill reading is not available right now', text: 'You can still enter the items yourself. Your photo is saved next to them.' },
};

/** Never a dead end: another photo, another try, or the same table to fill in by hand. */
function ReadingFailed({ calc, busy, onPhoto, onRetry, onManual }: { calc: Calculation; busy: boolean; onPhoto: (file: File) => void; onRetry: () => void; onManual: () => void }) {
  const error = calc.processing?.error ?? 'failed';
  const { title, text } = FAILURE[error];
  return (
    <section role="alert" className="flex flex-col items-center rounded-3xl border border-border bg-surface px-6 py-10 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-warning/10 text-warning">
        <TriangleAlert aria-hidden className="h-7 w-7" />
      </span>
      <h2 className="brand-title mt-4 text-2xl text-foreground">{title}</h2>
      <p className="mt-2 max-w-md text-base text-muted">{text}</p>
      <div className="mt-6 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center">
        {error === 'unreadable' ? (
          <BillPicker onPick={onPhoto} isLoading={busy} uploadLabel="Upload Clearer Photo" />
        ) : error === 'unavailable' ? null : (
          <Button className="min-h-13" onClick={onRetry} isLoading={busy}>
            {!busy && <RefreshCw aria-hidden className="h-5 w-5" />}
            Try Again
          </Button>
        )}
        <Button variant="secondary" size="lg" className="min-h-13" onClick={onManual} disabled={busy}>
          Enter Items Manually
        </Button>
      </div>
    </section>
  );
}

/** A better photo once there is a list: the items read before move to Deleted Items, so it asks first. */
function NewPhoto({ busy, onPick }: { busy: boolean; onPick: (file: File) => void }) {
  const [file, setFile] = useState<File | null>(null);
  return (
    <>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-medium text-muted transition hover:text-foreground has-disabled:pointer-events-none has-disabled:opacity-50 has-focus-visible:underline">
        <RefreshCw aria-hidden className="h-4 w-4" />
        Use a clearer photo
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            event.target.value = '';
          }}
        />
      </label>
      <ConfirmDialog
        isOpen={file !== null}
        onClose={() => setFile(null)}
        onConfirm={() => {
          if (file) onPick(file);
          setFile(null);
        }}
        isDangerous={false}
        title="Read the new photo?"
        description="The items read from the old photo move to Deleted Items. Items you added yourself stay."
        confirmLabel="Read it"
      />
    </>
  );
}
