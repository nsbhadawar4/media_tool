'use client';

import { useId, useState, type FormEvent } from 'react';
import { Pencil, Store, UserRound, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import type { Calculation } from '@/lib/api/calculations';
import { cn } from '@/utils/cn';

/** Who bought and who sold, with the button to change them while the bill is being edited. */
export function BillNames({ calc, editing, busy, onEdit }: { calc: Calculation; editing: boolean; busy: boolean; onEdit: () => void }) {
  return (
    <section aria-label="Buyer and seller" className="flex flex-col gap-4 rounded-2xl border border-border bg-surface px-5 py-4 sm:flex-row sm:items-center">
      <dl className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2">
        <Name icon={UserRound} label="Buyer name" value={calc.buyerName} />
        <Name icon={Store} label="Seller name" value={calc.sellerName} />
      </dl>
      {editing && (
        <Button variant="secondary" className="min-h-11 shrink-0" disabled={busy} onClick={onEdit}>
          <Pencil aria-hidden className="h-4 w-4" />
          {calc.buyerName ? 'Edit names' : 'Add names'}
        </Button>
      )}
    </section>
  );
}

const Name = ({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) => (
  <div className="min-w-0">
    <dt className="flex items-center gap-1.5 text-[13px] text-muted">
      <Icon aria-hidden className="h-3.5 w-3.5 shrink-0" />
      {label}
    </dt>
    <dd className={cn('mt-0.5 break-words text-base', value ? 'font-semibold text-foreground' : 'text-muted')}>{value || 'Not added yet'}</dd>
  </div>
);

/** The two names: the buyer must be there, the seller may be left out. */
export function NamesModal({ calc, saving, busy, onClose, onSubmit }: { calc: Calculation; /** Asked on the way to saving the list. */ saving: boolean; busy: boolean; onClose: () => void; onSubmit: (names: { buyerName: string; sellerName: string }) => void }) {
  const id = useId();
  const [buyerName, setBuyerName] = useState(calc.buyerName);
  const [sellerName, setSellerName] = useState(calc.sellerName);
  const [problem, setProblem] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!buyerName.trim()) return setProblem(true);
    onSubmit({ buyerName: buyerName.trim(), sellerName: sellerName.trim() });
  };
  return (
    <Modal isOpen onClose={onClose} title={saving ? 'Who is this bill for?' : 'Buyer and seller'} size="sm">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div>
          <Label htmlFor={`${id}b`}>
            Buyer name <span className="text-danger">*</span>
          </Label>
          <Input
            id={`${id}b`}
            autoFocus
            required
            autoComplete="off"
            maxLength={80}
            placeholder="Who is buying"
            value={buyerName}
            aria-invalid={problem || undefined}
            aria-describedby={problem ? `${id}p` : undefined}
            onChange={(event) => {
              setBuyerName(event.target.value);
              setProblem(false);
            }}
            className="h-12 text-base!"
          />
          {problem && (
            <p id={`${id}p`} role="alert" className="mt-1.5 text-[13px] text-danger">
              Please enter the buyer’s name.
            </p>
          )}
        </div>
        <div>
          <Label htmlFor={`${id}s`}>
            Seller name <span className="font-normal text-muted">(optional)</span>
          </Label>
          <Input id={`${id}s`} autoComplete="off" maxLength={80} placeholder="Your name or shop name" value={sellerName} onChange={(event) => setSellerName(event.target.value)} className="h-12 text-base!" />
          <p className="mt-1.5 text-[13px] text-muted">We fill this in on your next bill too.</p>
        </div>
        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="min-h-11 flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="min-h-11 flex-1" isLoading={busy}>
            {saving ? 'Save List' : 'Save names'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
