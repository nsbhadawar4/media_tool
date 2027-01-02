import type { Calculation } from '@/lib/api/calculations';
import { formatMoney, fullDate } from './format';

const LINE = '------------------------------';

/** The whole bill as plain text, to paste anywhere: date, names, every item and the total. What isn't known is left out. */
export function billText(calc: Calculation): string {
  const money = (minor: number) => formatMoney(minor, calc.currency);
  const items = calc.items.map((item, i) => {
    const quantity = item.quantity === null ? null : `${item.quantity}${item.unit ? ` ${item.unit}` : ''}`;
    const sum = quantity !== null && item.unitPriceMinor !== null ? `${quantity} × ${money(item.unitPriceMinor)}` : quantity;
    const total = item.totalMinor === null ? 'price not clear' : money(item.totalMinor);
    return `${i + 1}. ${item.name || 'Unclear item'}: ${sum ? `${sum} = ` : ''}${total}`;
  });
  const { totals } = calc;
  return [
    calc.title,
    `Date: ${fullDate(calc.createdAt)}`,
    ...(calc.sellerName ? [`Seller: ${calc.sellerName}`] : []),
    ...(calc.buyerName ? [`Buyer: ${calc.buyerName}`] : []),
    LINE,
    ...items,
    LINE,
    ...(totals
      ? [
          `Total items: ${calc.items.length}`,
          ...(calc.discountMinor || calc.extraChargesMinor ? [`Subtotal: ${money(totals.subtotalMinor)}`] : []),
          ...(calc.discountMinor ? [`Discount: − ${money(calc.discountMinor)}`] : []),
          ...(calc.extraChargesMinor ? [`Extra charges: + ${money(calc.extraChargesMinor)}`] : []),
          `${totals.missing ? 'TOTAL SO FAR' : 'TOTAL'}: ${money(totals.grandTotalMinor)}`,
        ]
      : []),
  ].join('\n');
}

/** Puts text on the clipboard; also where the browser only offers the old way (a page not on https). */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Not offered, or refused: the old way below.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const copied = document.execCommand('copy');
  area.remove();
  if (!copied) throw new Error('The list could not be copied. Please try again.');
}
