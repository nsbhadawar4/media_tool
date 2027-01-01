'use client';

import { useId, useState, type FormEvent } from 'react';
import { lineTotal, MAX_PRICE_MINOR, parseMoney, parseQuantity } from 'media-tool-backend/calculationMoney';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import type { CalculationItem, ItemInput } from '@/lib/api/calculations';
import { formatMoney, moneyInput } from '@/lib/calculations/format';

/** Adds an item, or changes one. The line's total follows the typing, by the server's own arithmetic; the server works it out again on saving. */
export function ItemForm({ item, currency, busy, onSave, onCancel }: { item?: CalculationItem; currency: string; busy: boolean; onSave: (input: ItemInput) => void; onCancel: () => void }) {
  const id = useId();
  const [name, setName] = useState(item?.name ?? '');
  const [quantity, setQuantity] = useState(item?.quantity ?? '');
  const [unit, setUnit] = useState(item?.unit ?? '');
  const [price, setPrice] = useState(item && item.unitPriceMinor !== null ? moneyInput(item.unitPriceMinor) : '');
  const [tried, setTried] = useState(false);

  const quantityValue = parseQuantity(quantity);
  const priceValue = parseMoney(price, MAX_PRICE_MINOR);
  const problems = {
    name: name.trim() ? '' : 'Please enter the item name.',
    quantity: quantityValue === null ? 'Please enter a valid quantity.' : '',
    price: priceValue === null ? 'Please enter a valid amount.' : '',
  };
  const total = quantityValue !== null && priceValue !== null ? formatMoney(lineTotal(quantityValue, priceValue), currency) : '—';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (problems.name || problems.quantity || problems.price) return;
    onSave({ name: name.trim(), quantity: quantity.trim(), unit: unit.trim(), price: price.trim() });
  };
  const wrong = (field: keyof typeof problems) => tried && problems[field] !== '';
  const message = (field: keyof typeof problems) =>
    wrong(field) && (
      <p id={`${id}-${field}-problem`} className="mt-1.5 text-[13px] text-danger">
        {problems[field]}
      </p>
    );
  const invalid = (field: keyof typeof problems) => ({ 'aria-invalid': wrong(field) || undefined, 'aria-describedby': wrong(field) ? `${id}-${field}-problem` : undefined });
  // 16px type: smaller makes an iPhone zoom into the field.
  const size = 'h-12 text-base!';

  return (
    <form onSubmit={submit} noValidate className="p-4 sm:p-5">
      {item?.billText && (
        <p className="mb-4 rounded-xl bg-surface-hover px-3.5 py-2.5 text-sm text-foreground-soft">
          On the bill: <span className="font-semibold text-foreground">{item.billText}</span>
        </p>
      )}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)]">
        <div className="col-span-2 md:col-span-1">
          <Label htmlFor={`${id}-name`}>Item name</Label>
          <Input id={`${id}-name`} autoFocus={!item || !item.name} autoComplete="off" maxLength={120} placeholder="Rice" value={name} onChange={(e) => setName(e.target.value)} className={size} {...invalid('name')} />
          {message('name')}
        </div>
        <div>
          <Label htmlFor={`${id}-quantity`}>Quantity</Label>
          <Input id={`${id}-quantity`} autoFocus={Boolean(item?.name) && item?.quantity === null} inputMode="decimal" autoComplete="off" maxLength={12} placeholder="2" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={size} {...invalid('quantity')} />
          {message('quantity')}
        </div>
        <div>
          <Label htmlFor={`${id}-unit`}>Unit<span className="md:hidden"> (optional)</span></Label>
          <Input id={`${id}-unit`} autoComplete="off" maxLength={12} placeholder="kg, pcs" value={unit} onChange={(e) => setUnit(e.target.value)} className={size} />
        </div>
        <div className="col-span-2 md:col-span-1">
          <Label htmlFor={`${id}-price`}>Price for one</Label>
          <Input id={`${id}-price`} inputMode="decimal" autoComplete="off" maxLength={16} placeholder="120" value={price} onChange={(e) => setPrice(e.target.value)} className={size} {...invalid('price')} />
          {message('price')}
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p aria-live="polite" className="text-base text-muted">
          Item total: <span className="font-semibold tabular-nums text-foreground">{total}</span>
        </p>
        <div className="flex gap-3">
          <Button type="button" variant="secondary" size="lg" className="min-h-12 flex-1 sm:flex-none" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" className="min-h-12 flex-1 sm:flex-none" isLoading={busy}>
            {item ? 'Save' : 'Add Item'}
          </Button>
        </div>
      </div>
    </form>
  );
}
