'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import type { AdminContentItem } from '@/lib/api/adminContent';
import { cn } from '@/utils/cn';

/**
 * Numbered rows in page order, each with a handle: drag it (mouse or touch), or focus it and use the up
 * and down arrow keys. The order is the entry's saved one; dropping reports its new position (1 = first).
 */
export function SortableSections({
  items,
  siblings,
  locked,
  lockedHint,
  isOn,
  onMove,
  render,
}: {
  items: AdminContentItem[];
  /** All of them, whatever is searched or filtered: what a position counts among. */
  siblings: AdminContentItem[];
  locked: boolean;
  lockedHint?: string;
  /** Rows that are off get a dashed outline. */
  isOn: (item: AdminContentItem) => boolean;
  onMove: (item: AdminContentItem, position: number) => void;
  render: (item: AdminContentItem) => ReactNode;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ id: string; from: number; to: number } | null>(null);

  const start = (e: PointerEvent<HTMLButtonElement>, item: AdminContentItem, index: number) => {
    if (locked || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: item.id, from: index, to: index });
  };
  const over = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag || !listRef.current) return;
    const rows = [...listRef.current.children];
    // Its place is after every other row whose middle is above the pointer.
    const to = rows.filter((row, i) => {
      const box = row.getBoundingClientRect();
      return i !== drag.from && box.top + box.height / 2 < e.clientY;
    }).length;
    if (to === drag.to) return;
    setDrag({ ...drag, to });
    // Follows the pointer through a list longer than the screen.
    rows[Math.min(rows.length - 1, Math.max(0, to + Math.sign(to - drag.to)))]?.scrollIntoView({ block: 'nearest' });
  };
  const drop = (item: AdminContentItem) => {
    if (drag && drag.to !== drag.from) onMove(item, drag.to + 1);
    setDrag(null);
  };
  const onKeyDown = (e: KeyboardEvent, item: AdminContentItem, index: number) => {
    if (e.key === 'Escape') return setDrag(null);
    const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    const target = index + step;
    if (!locked && target >= 0 && target < siblings.length) onMove(item, target + 1);
  };

  return (
    <ol ref={listRef} className="flex min-w-0 flex-col gap-2.5">
      {items.map((item) => {
        const index = siblings.findIndex((s) => s.id === item.id);
        const line = drag && drag.to !== drag.from && index === drag.to ? (drag.to < drag.from ? '-top-[7px]' : '-bottom-[7px]') : null;
        return (
          <li
            key={item.id}
            data-section={item.key}
            className={cn(
              'relative flex min-w-0 items-start gap-2 rounded-2xl border py-3.5 pl-2 pr-3.5 transition-colors sm:items-center sm:gap-3 sm:pr-4',
              drag?.id === item.id ? 'border-accent bg-accent/5 opacity-60' : isOn(item) ? 'border-border bg-surface' : 'border-dashed border-border-strong bg-surface',
            )}
          >
            {line && <span aria-hidden className={cn('absolute inset-x-2 h-0.5 rounded-full bg-accent', line)} />}
            <button
              type="button"
              // Not `disabled`: it would lose the focus after each arrow key, while the move is saved.
              aria-disabled={locked}
              aria-label={`Move ${item.title}, position ${index + 1} of ${siblings.length}. Drag, or press the up or down arrow key.`}
              title={lockedHint ?? 'Drag to reorder'}
              onPointerDown={(e) => start(e, item, index)}
              onPointerMove={over}
              onPointerUp={() => drop(item)}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => onKeyDown(e, item, index)}
              className={cn(
                'flex h-9 w-7 shrink-0 touch-none items-center justify-center rounded-lg text-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                lockedHint ? 'cursor-not-allowed opacity-35' : drag ? 'cursor-grabbing' : 'cursor-grab hover:bg-surface-hover hover:text-foreground',
              )}
            >
              <GripVertical className="h-4 w-4" aria-hidden />
            </button>
            <span aria-hidden className="w-6 shrink-0 pt-2 text-sm font-semibold tabular-nums text-subtle sm:pt-0">
              {String(index + 1).padStart(2, '0')}
            </span>
            {render(item)}
          </li>
        );
      })}
    </ol>
  );
}
