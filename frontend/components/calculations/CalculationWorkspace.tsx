'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Archive, ArchiveRestore, ArrowLeft, Check, ClipboardCopy, Copy, Eye, Pencil, RefreshCw, RotateCcw, Save, Trash2, TriangleAlert } from 'lucide-react';
import { BillDates } from './BillDates';
import { BillNames, NamesModal } from './BillNames';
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
import { billText, copyText } from '@/lib/calculations/copy';
import { STATUS, formatMoney } from '@/lib/calculations/format';
import { BILLS_PATH, DELETED_PATH, SAVED_PATH, billPath } from '@/lib/calculations/paths';
import { prepareBill } from '@/lib/calculations/photo';
import { useCalculation } from '@/lib/calculations/useCalculation';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { useToast } from '@/lib/toast/ToastContext';
import { cn } from '@/utils/cn';

/**
 * One bill: being read, then its items, the total, and saving. It opens to look at; the Edit button
 * turns changing on, and Done turns it off again.
 */
export function CalculationWorkspace({ id, startEditing = false }: { id: string; startEditing?: boolean }) {
  const router = useNavigationRouter();
  const toast = useToast();
  const { query, change, busy } = useCalculation(id);
  const [isRenaming, setIsRenaming] = useState(false);
  const [asksToSave, setAsksToSave] = useState(false);
  const [wantsToEdit, setWantsToEdit] = useState(startEditing);
  /** The names are open: on their own, or because the list can't be saved without a buyer. */
  const [names, setNames] = useState<'edit' | 'save' | null>(null);
  const [asksToDelete, setAsksToDelete] = useState(false);
  /** "Write List Myself" after a bill that couldn't be read. */
  const [byHand, setByHand] = useState(false);
  const calc = query.data;

  const home = calc?.trashedAt ? { href: DELETED_PATH, label: 'Deleted Bills' } : calc?.status === 'completed' ? { href: SAVED_PATH, label: 'Saved Lists' } : { href: BILLS_PATH, label: 'Uploaded Bills' };
  const back = (
    <Link href={home.href} className="inline-flex min-h-11 items-center gap-2 text-[15px] font-medium text-muted transition hover:text-foreground">
      <ArrowLeft aria-hidden className="h-4 w-4" />
      {home.label}
    </Link>
  );
  if (query.isPending) return <FullPageSpinner label="Loading your bill…" />;
  if (query.isError && !calc) {
    return (
      <div className="space-y-4">
        {back}
        <ErrorState error={query.error} onRetry={query.error instanceof ApiError && query.error.status === 404 ? undefined : () => void query.refetch()} subject="this bill" />
      </div>
    );
  }
  if (!calc) return null;

  const isReading = calc.status === 'processing';
  const readOnly = calc.status === 'archived' || calc.trashedAt !== null;
  const editing = wantsToEdit && !readOnly && !isReading;
  const failed = !readOnly && calc.processing?.step === 'failed' && calc.items.length === 0 && !byHand;

  const save = async (confirm: boolean, now: Calculation = calc) => {
    if (!now.buyerName && now.items.length > 0 && !now.totals?.missing) return setNames('save');
    // Something uncertain is saved only after a clear yes; the server asks the same.
    const uncertain = calc.totals && (calc.totals.toCheck > 0 || calc.totals.receipt === 'mismatch') && calc.totals.missing === 0;
    if (uncertain && !confirm) return setAsksToSave(true);
    const saved = await change(() => calculationsApi.complete(id, confirm));
    setAsksToSave(false);
    if (!saved) return;
    setWantsToEdit(false);
    toast.success('Saved. You will find it in Saved Lists.');
  };
  const saveNames = async (input: { buyerName: string; sellerName: string }) => {
    const updated = await change(() => calculationsApi.update(id, input));
    if (!updated) return;
    setNames(null);
    if (names === 'save') await save(false, updated);
  };
  const copyList = () =>
    copyText(billText(calc)).then(
      () => toast.success('List copied. Now paste it anywhere.'),
      (err: unknown) => toast.error(err instanceof Error ? err.message : 'The list could not be copied. Please try again.'),
    );
  const leave = async (work: Parameters<typeof change>[0], message: string) => {
    if (!(await change(work))) return;
    toast.success(message);
    router.push(BILLS_PATH);
  };
  const attach = (file: File) => {
    setByHand(false);
    void change(async () => calculationsApi.attachBill(id, await prepareBill(file)));
  };

  const icon = 'h-4 w-4';
  const menu = [
    { label: 'Change name', icon: <Pencil className={icon} />, onClick: () => setIsRenaming(true) },
    {
      label: 'Duplicate bill',
      icon: <Copy className={icon} />,
      onClick: () =>
        void calculationsApi.duplicate(id).then(
          ({ data }) => {
            toast.success('A copy was made.');
            router.push(billPath(data.id));
          },
          (err: unknown) => toast.error(err instanceof Error ? err.message : 'Something went wrong. Please try again.'),
        ),
    },
    { label: 'Move to archive', icon: <Archive className={icon} />, onClick: () => void leave(() => calculationsApi.archive(id), 'Moved to the archive. You will find it in Uploaded Bills, under Archive.') },
    { label: 'Delete', icon: <Trash2 className={icon} />, danger: true, divider: true, onClick: () => setAsksToDelete(true) },
  ];

  return (
    <div className="space-y-5">
      <div>
        {back}
        <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="brand-title break-words text-[26px] leading-tight text-foreground sm:text-[32px]">{calc.title}</h1>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2">
              <Badge variant={STATUS[calc.status].variant}>{STATUS[calc.status].label}</Badge>
              <BillDates calc={calc} inline />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!isReading && calc.items.length > 0 && (
              <Button variant="secondary" className="min-h-11" onClick={() => void copyList()}>
                <ClipboardCopy aria-hidden className={icon} />
                Copy List
              </Button>
            )}
            {!readOnly && !isReading && <DropdownMenu items={menu} triggerLabel="More actions for this bill" sheetTitle={calc.title} width={190} />}
          </div>
        </div>
      </div>

      {!readOnly && !isReading && !failed && (
        <div className={cn('flex flex-col gap-3 rounded-2xl border px-5 py-4 sm:flex-row sm:items-center sm:justify-between', editing ? 'border-accent! bg-accent/10' : 'border-border bg-surface')}>
          <p role="status" className="flex items-start gap-3 text-[15px] text-foreground-soft">
            {editing ? <Pencil aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-accent-2" /> : <Eye aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-muted" />}
            <span>
              <span className="font-semibold text-foreground">{editing ? 'You are editing.' : 'You are only viewing.'}</span> {editing ? 'Press Done when you have finished.' : 'Press Edit to change something.'}
            </span>
          </p>
          <Button variant={editing ? 'primary' : 'secondary'} className="min-h-11 shrink-0" disabled={busy} onClick={() => setWantsToEdit(!editing)}>
            {editing ? <Check aria-hidden className={icon} /> : <Pencil aria-hidden className={icon} />}
            {editing ? 'Done' : 'Edit'}
          </Button>
        </div>
      )}

      {readOnly && (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-hover/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[15px] text-foreground-soft">{calc.trashedAt ? 'This bill is deleted. Bring it back to make changes.' : 'This bill is in the archive. Move it back to make changes.'}</p>
          <Button variant="secondary" disabled={busy} onClick={() => void change(() => (calc.trashedAt ? calculationsApi.restore(id) : calculationsApi.unarchive(id)))}>
            {calc.trashedAt ? <RotateCcw aria-hidden className={icon} /> : <ArchiveRestore aria-hidden className={icon} />}
            {calc.trashedAt ? 'Bring back' : 'Move out of archive'}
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
          <ReadingFailed calc={calc} busy={busy} onPhoto={attach} onRetry={() => void change(() => calculationsApi.readAgain(id))} onManual={() => {
              setByHand(true);
              setWantsToEdit(true);
            }} />
          <BillPhoto calc={calc} />
        </div>
      ) : (
        <>
          <BillNames calc={calc} editing={editing} busy={busy} onEdit={() => setNames('edit')} />
          {!readOnly && calc.totals && calc.file && calc.totals.missing + calc.totals.toCheck > 0 && (
            <div role="status" className="flex items-start gap-3 rounded-2xl bg-warning/10 px-5 py-4">
              <TriangleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
              <p className="text-[15px] text-foreground-soft">
                <span className="font-semibold text-foreground">Please check your items.</span>{' '}
                {calc.totals.missing > 0 ? 'We couldn’t clearly read some parts of the bill.' : 'Look at the marked items and compare them with your bill.'} {!editing && 'Press Edit to correct them.'}
              </p>
            </div>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
            {/* The list starts with its form open for someone who writes it by hand. */}
            <ItemList key={editing ? 'editing' : 'viewing'} calc={calc} change={change} busy={busy} readOnly={!editing} startOpen={byHand || !calc.file} />
            <div className="space-y-5 lg:sticky lg:top-0">
              <SummaryCard calc={calc} busy={busy} readOnly={readOnly} editing={editing} onDetails={async (input) => (await change(() => calculationsApi.update(id, input))) !== null} onSave={() => void save(false)} />
              <BillPhoto calc={calc} />
              {editing && calc.file && (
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
                {calc.status === 'completed' ? 'Saved' : 'Save List'}
              </Button>
            </div>
          )}
        </>
      )}

      {names && <NamesModal calc={calc} saving={names === 'save'} busy={busy} onClose={() => setNames(null)} onSubmit={(input) => void saveNames(input)} />}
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
        isOpen={asksToDelete}
        onClose={() => setAsksToDelete(false)}
        onConfirm={() => void leave(() => calculationsApi.trash(id), 'Moved to Deleted Bills. You can bring it back from there.')}
        title="Delete this bill?"
        description={`“${calc.title}” will move to Deleted Bills. You can bring it back any time.`}
        confirmLabel="Delete"
        isLoading={busy}
      />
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
          Write List Myself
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
        description="The new photo takes the place of the old one. Items read from the old photo move to Deleted Items. Items you added yourself stay."
        confirmLabel="Read it"
      />
    </>
  );
}
