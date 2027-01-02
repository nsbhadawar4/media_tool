'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleHelp, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ItemForm } from './ItemForm';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { calculationsApi, type Calculation, type CalculationItem } from '@/lib/api/calculations';
import type { ApiResult } from '@/lib/api/client';
import { formatMoney, itemAdvice, itemsLabel } from '@/lib/calculations/format';
import { cn } from '@/utils/cn';

type Change = (work: () => Promise<ApiResult<Calculation>>) => Promise<Calculation | null>;

const STATE = {
  ok: { label: 'Read clearly', icon: CheckCircle2, className: 'text-success' },
  check: { label: 'Please check', icon: AlertTriangle, className: 'text-warning' },
  checked: { label: 'Checked by you', icon: CheckCircle2, className: 'text-success' },
  missing: { label: 'Could not read', icon: CircleHelp, className: 'text-danger' },
} as const;

/** How sure an item is, at a glance: light green, yellow or red behind the whole row. */
const TINT = { ok: 'bg-green-600/7', check: 'bg-amber-400/12', missing: 'bg-danger/7' } as const;

/** Same columns for the heading row and every item; on a phone each item is a card instead. */
const COLUMNS = 'md:grid md:grid-cols-[minmax(0,1fr)_6rem_7rem_7.5rem_6rem] md:items-center md:gap-3';

/** The item's place in the list, in its own column before the name. */
const NUMBER = 'w-8 shrink-0 tabular-nums md:w-10';

const FormNumber = ({ number }: { number: number }) => <p className="px-4 pt-4 text-[15px] font-semibold text-muted sm:px-5">Item {number}</p>;

/** "Your Items": what was read or typed, with what to check, each one open to change; and Deleted Items below. */
export function ItemList({ calc, change, busy, readOnly, startOpen }: { calc: Calculation; change: Change; busy: boolean; readOnly: boolean; startOpen: boolean }) {
  const [open, setOpen] = useState<string | null>(!readOnly && calc.items.length === 0 && startOpen ? 'new' : null);
  const [forDeletion, setForDeletion] = useState<CalculationItem | null>(null);

  const save = async (work: () => Promise<ApiResult<Calculation>>, next: string | null = null) => {
    if (await change(work)) setOpen(next);
  };

  return (
    <section aria-labelledby="your-items" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="your-items" className="brand-title text-xl text-foreground">
          Your Items <span className="text-base font-normal text-muted">({calc.items.length})</span>
        </h2>
      </div>

      <div className="mt-3 overflow-hidden rounded-2xl border border-border bg-surface">
        {calc.items.length > 0 && (
          <div aria-hidden className="hidden border-b border-border bg-surface-hover/60 px-5 py-2.5 text-[13px] font-semibold text-muted md:flex">
            <span className={NUMBER}>No.</span>
            <div className={cn('min-w-0 flex-1', COLUMNS)}>
              <span>Item</span>
              <span className="text-right">Quantity</span>
              <span className="text-right">Price</span>
              <span className="text-right">Total</span>
              <span />
            </div>
          </div>
        )}
        {calc.items.length === 0 && open !== 'new' && <p className="px-5 py-10 text-center text-base text-muted">{readOnly ? 'No items yet. Press “Edit” at the top to write your list.' : 'No items yet. Press “Add Item” to write your list.'}</p>}
        <ul>
          {calc.items.map((item, index) => (
            <li key={item.id} className="border-b border-border last:border-b-0">
              {open === item.id ? (
                <>
                  <FormNumber number={index + 1} />
                  <ItemForm item={item} currency={calc.currency} busy={busy} onCancel={() => setOpen(null)} onSave={(input) => void save(() => calculationsApi.updateItem(calc.id, item.id, input))} />
                </>
              ) : (
                <Row
                  number={index + 1}
                  item={item}
                  currency={calc.currency}
                  busy={busy}
                  readOnly={readOnly}
                  onEdit={() => setOpen(item.id)}
                  onDelete={() => void change(() => calculationsApi.deleteItem(calc.id, item.id))}
                />
              )}
            </li>
          ))}
        </ul>
        {open === 'new' && (
          <div className={cn(calc.items.length > 0 && 'border-t border-border')}>
            <FormNumber number={calc.items.length + 1} />
            <ItemForm
              // A fresh form after each one added, so a whole list can be typed in a row.
              key={calc.items.length}
              currency={calc.currency}
              busy={busy}
              onCancel={() => setOpen(null)}
              onSave={(input) => void save(() => calculationsApi.addItem(calc.id, input), 'new')}
            />
          </div>
        )}
      </div>

      {!readOnly && open !== 'new' && (
        <Button variant="secondary" size="lg" className="mt-3 min-h-12 w-full text-base! sm:w-auto" onClick={() => setOpen('new')}>
          <Plus aria-hidden className="h-5 w-5" />
          Add Item
        </Button>
      )}

      {calc.deletedItems.length > 0 && (
        <details className="group mt-5 rounded-2xl border border-border bg-surface">
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-5 py-3 text-[15px] font-medium text-foreground-soft">
            <Trash2 aria-hidden className="h-4 w-4 text-muted" />
            Deleted Items ({itemsLabel(calc.deletedItems.length)})
          </summary>
          <ul className="border-t border-border">
            {calc.deletedItems.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3 last:border-b-0">
                <p className="min-w-0 flex-1 basis-40 break-words text-[15px] text-muted">
                  <span className="text-foreground-soft">{item.name || 'Unclear item'}</span>
                  {item.totalMinor !== null && ` · ${formatMoney(item.totalMinor, calc.currency)}`}
                </p>
                {!readOnly && (
                  <div className="flex gap-2">
                    <Button variant="secondary" disabled={busy} onClick={() => void change(() => calculationsApi.restoreItem(calc.id, item.id))}>
                      <RotateCcw aria-hidden className="h-4 w-4" />
                      Restore
                    </Button>
                    <Button variant="danger" disabled={busy} onClick={() => setForDeletion(item)}>
                      Delete forever
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <ConfirmDialog
        isOpen={forDeletion !== null}
        onClose={() => setForDeletion(null)}
        onConfirm={() => {
          if (forDeletion) void change(() => calculationsApi.deleteItemForever(calc.id, forDeletion.id)).then(() => setForDeletion(null));
        }}
        title="Delete this item forever?"
        description={`“${forDeletion?.name || 'Unclear item'}” will be gone. You can’t bring it back.`}
        confirmLabel="Delete forever"
        isLoading={busy}
      />
    </section>
  );
}

function Row({ number, item, currency, busy, readOnly, onEdit, onDelete }: { number: number; item: CalculationItem; currency: string; busy: boolean; readOnly: boolean; onEdit: () => void; onDelete: () => void }) {
  const advice = itemAdvice(item, currency);
  const state = STATE[item.state === 'ok' && item.checked ? 'checked' : item.state];
  const name = item.name || 'Unclear item';
  const unknown = <span className="font-semibold text-danger">?</span>;
  const quantity = item.quantity === null ? unknown : `${item.quantity}${item.unit ? ` ${item.unit}` : ''}`;
  const price = item.unitPriceMinor === null ? unknown : formatMoney(item.unitPriceMinor, currency);
  const iconButton = 'flex h-11 w-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold text-muted transition hover:bg-surface-hover disabled:opacity-50';

  return (
    <div className={cn('flex px-4 py-3.5 sm:px-5', TINT[item.state])}>
      <p className={cn(NUMBER, 'text-base font-semibold text-muted md:flex md:h-11 md:items-center')}>{number}.</p>
      <div className="min-w-0 flex-1">
        <div className={COLUMNS}>
          <div className="flex items-start justify-between gap-3 md:block">
            <p className={cn('min-w-0 break-words text-base font-semibold', item.name ? 'text-foreground' : 'text-danger')}>{name}</p>
            <p className="shrink-0 text-base font-semibold tabular-nums text-foreground md:hidden">{item.totalMinor === null ? '—' : formatMoney(item.totalMinor, currency)}</p>
          </div>
          <p className="mt-0.5 text-[15px] tabular-nums text-muted md:hidden">
            {quantity} × {price}
          </p>
          <p className="hidden text-right text-[15px] tabular-nums text-foreground-soft md:block">{quantity}</p>
          <p className="hidden text-right text-[15px] tabular-nums text-foreground-soft md:block">{price}</p>
          <p className="hidden text-right text-base font-semibold tabular-nums text-foreground md:block">{item.totalMinor === null ? '—' : formatMoney(item.totalMinor, currency)}</p>
          {!readOnly && (
            <div className="hidden justify-end md:flex">
              <button type="button" className={cn(iconButton, 'hover:text-foreground')} onClick={onEdit} disabled={busy} aria-label={`Edit ${name}`}>
                <Pencil aria-hidden className="h-4 w-4" />
                Edit
              </button>
              <button type="button" className={cn(iconButton, 'hover:text-danger')} onClick={onDelete} disabled={busy} aria-label={`Delete ${name}`}>
                <Trash2 aria-hidden className="h-4 w-4" />
                Delete
              </button>
            </div>
          )}
        </div>

        {(item.state !== 'ok' || item.source === 'scan') && (
          <p className={cn('mt-1.5 flex items-center gap-1.5 text-[13px] font-semibold', state.className)}>
            <state.icon aria-hidden className="h-4 w-4 shrink-0" />
            {state.label}
          </p>
        )}
        {advice && <p className="mt-1 text-sm text-foreground-soft">{advice}</p>}
        {item.state !== 'ok' && item.billText && (
          <p className="mt-0.5 break-words text-sm text-muted">
            On the bill: <span className="font-medium text-foreground-soft">{item.billText}</span>
          </p>
        )}
        {/* A phone has room for named buttons; wider screens have the two icons above. */}
        {!readOnly && (
          <div className="mt-3 flex gap-2 md:hidden">
            <Button variant="secondary" className="min-h-11 flex-1" onClick={onEdit} disabled={busy}>
              <Pencil aria-hidden className="h-4 w-4" />
              Edit
            </Button>
            <Button variant="danger" className="min-h-11 flex-1" onClick={onDelete} disabled={busy}>
              <Trash2 aria-hidden className="h-4 w-4" />
              Delete
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
