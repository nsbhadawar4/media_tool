'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Save, TriangleAlert } from 'lucide-react';
import { MAX_TOTAL_MINOR, parseMoney } from 'media-tool-backend/calculationMoney';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { type Calculation, type DetailsInput } from '@/lib/api/calculations';
import { formatMoney, moneyInput } from '@/lib/calculations/format';
import { SAVED_PATH } from '@/lib/calculations/paths';
import { cn } from '@/utils/cn';

interface Props {
  calc: Calculation;
  busy: boolean;
  /** In the archive or deleted: nothing can be done here. */
  readOnly: boolean;
  /** The discount, charges and bill total can be typed. */
  editing: boolean;
  onDetails: (input: DetailsInput) => Promise<boolean>;
  onSave: () => void;
}

/** The sum, how it compares with the bill's own total, and Save List. */
export function SummaryCard({ calc, busy, readOnly, editing, onDetails, onSave }: Props) {
  const { totals, currency } = calc;
  if (!totals) return null;
  const money = (minor: number) => formatMoney(minor, currency);
  const extras = calc.discountMinor > 0 || calc.extraChargesMinor > 0;

  return (
    <section aria-label="Total" className="rounded-2xl border border-border bg-surface p-5">
      <h2 className="brand-title text-xl text-foreground">Total</h2>
      <dl className="mt-4 space-y-2.5 text-[15px]">
        {/* One total. The sum of the items is only worth showing when something is added to it or taken off. */}
        {extras && <Line label="Items" value={money(totals.subtotalMinor)} />}
        {calc.discountMinor > 0 && <Line label="Discount" value={`− ${money(calc.discountMinor)}`} />}
        {calc.extraChargesMinor > 0 && <Line label="Extra charges" value={`+ ${money(calc.extraChargesMinor)}`} />}
        <div className={cn('flex items-baseline justify-between gap-3', extras && 'border-t border-border pt-3')}>
          <dt className="text-base font-semibold text-foreground">{totals.missing ? 'Total so far' : 'Total'}</dt>
          <dd className="min-w-0 break-all text-right text-3xl font-semibold tabular-nums text-foreground">{money(totals.grandTotalMinor)}</dd>
        </div>
      </dl>

      <TotalNotice calc={calc} />

      {editing && (
          <details className="mt-4 rounded-xl border border-border" open={extras || undefined}>
            <summary className="flex min-h-11 cursor-pointer items-center px-4 py-2.5 text-[15px] font-medium text-foreground-soft">Discount, extra charges, bill total</summary>
            <div className="space-y-3 border-t border-border p-4">
              <MoneyField key={`d${calc.discountMinor}`} label="Discount" value={calc.discountMinor || null} onSave={(discount) => onDetails({ discount })} />
              <MoneyField key={`e${calc.extraChargesMinor}`} label="Extra charges (tax, delivery…)" value={calc.extraChargesMinor || null} onSave={(extraCharges) => onDetails({ extraCharges })} />
              <MoneyField key={`r${calc.receiptTotalMinor}`} label="Total written on the bill" value={calc.receiptTotalMinor} onSave={(value) => onDetails({ receiptTotal: value || null })} />
            </div>
          </details>
      )}
      {!readOnly && (
        <>
          <Button className="mt-5 min-h-13 w-full max-lg:hidden" onClick={onSave} isLoading={busy} disabled={calc.status === 'completed'}>
            {!busy && (calc.status === 'completed' ? <CheckCircle2 aria-hidden className="h-5 w-5" /> : <Save aria-hidden className="h-5 w-5" />)}
            {calc.status === 'completed' ? 'Saved' : 'Save List'}
          </Button>
          <p className="mt-3 text-center text-sm text-muted">
            {calc.status === 'completed' ? (
              <>
                This list is kept in{' '}
                <Link href={SAVED_PATH} className="font-semibold text-accent-2 underline underline-offset-2">
                  Saved Lists
                </Link>
                .
              </>
            ) : (
              'After saving, you will find it in Saved Lists.'
            )}
          </p>
        </>
      )}
    </section>
  );
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-muted">{label}</dt>
    <dd className="tabular-nums text-foreground-soft">{value}</dd>
  </div>
);

/** One message: what matters most about this total. */
function TotalNotice({ calc }: { calc: Calculation }) {
  const totals = calc.totals!;
  const money = (minor: number) => formatMoney(minor, calc.currency);
  const notice = (tone: 'good' | 'warn', title: string, text?: string) => (
    <div role="status" className={cn('mt-4 flex items-start gap-2.5 rounded-xl px-4 py-3 text-[15px]', tone === 'good' ? 'bg-success/10' : 'bg-warning/10')}>
      {tone === 'good' ? <CheckCircle2 aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-success" /> : <TriangleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warning" />}
      <div>
        <p className="font-semibold text-foreground">{title}</p>
        {text && <p className="mt-0.5 text-foreground-soft">{text}</p>}
      </div>
    </div>
  );
  if (totals.discountTooBig) return notice('warn', 'The discount is more than the total', 'Please check the discount.');
  if (totals.missing) return notice('warn', totals.missing === 1 ? '1 item is not counted yet' : `${totals.missing} items are not counted yet`, 'Fill in what is missing to get the full total.');
  if (totals.receipt === 'mismatch') {
    return notice('warn', 'Total does not match', `The bill says ${money(calc.receiptTotalMinor!)}, which is ${money(Math.abs(calc.receiptTotalMinor! - totals.grandTotalMinor))} ${calc.receiptTotalMinor! > totals.grandTotalMinor ? 'more' : 'less'}. Please check the items.`);
  }
  if (totals.toCheck === 1) return notice('warn', 'Please check 1 item', 'It is marked in the list. Compare it with your bill.');
  if (totals.toCheck) return notice('warn', `Please check ${totals.toCheck} items`, 'They are marked in the list. Compare them with your bill.');
  if (totals.receipt === 'match' && calc.items.length) return notice('good', 'Total matches the bill');
  return null;
}

/** An amount saved when the field is left (or Enter is pressed), if it changed and is valid. */
function MoneyField({ label, value, onSave }: { label: string; value: number | null; onSave: (value: string) => Promise<boolean> }) {
  const id = useId();
  const saved = value === null ? '' : moneyInput(value);
  const [text, setText] = useState(saved);
  const [problem, setProblem] = useState(false);
  const save = async () => {
    const next = text.trim();
    if (next === saved) return setProblem(false);
    if (next !== '' && parseMoney(next, MAX_TOTAL_MINOR) === null) return setProblem(true);
    setProblem(false);
    if (!(await onSave(next))) setText(saved);
  };
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        maxLength={16}
        placeholder="0"
        value={text}
        aria-invalid={problem || undefined}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => void save()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        className="h-12 text-base!"
      />
      {problem && <p className="mt-1.5 text-[13px] text-danger">Please enter a valid amount.</p>}
    </div>
  );
}
