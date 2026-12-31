'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarRange, Check, ChevronDown } from 'lucide-react';
import { usePresence } from '@/hooks/usePresence';
import { cn } from '@/utils/cn';

export type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom';

export interface DateRange {
  preset: DatePreset;
  /** yyyy-mm-dd, for the custom range. */
  fromDay: string;
  toDay: string;
}

export const ALL_TIME: DateRange = { preset: 'all', fromDay: '', toDay: '' };

const PRESETS: ReadonlyArray<{ label: string; value: DatePreset }> = [
  { label: 'All time', value: 'all' },
  { label: 'Today', value: 'today' },
  { label: 'Last 7 days', value: '7d' },
  { label: 'Last 30 days', value: '30d' },
  { label: 'Custom range', value: 'custom' },
];

/**
 * The range as ISO bounds in the admin's own timezone: "today" starts at their local midnight,
 * and a custom range covers whole local days.
 */
export function rangeToBounds(range: DateRange): { from?: string; to?: string } {
  const startOfDay = (d: Date) => {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
  };
  const now = new Date();
  switch (range.preset) {
    case 'today':
      return { from: startOfDay(now).toISOString() };
    case '7d':
      return { from: new Date(now.getTime() - 7 * 86_400_000).toISOString() };
    case '30d':
      return { from: new Date(now.getTime() - 30 * 86_400_000).toISOString() };
    case 'custom': {
      const from = range.fromDay ? new Date(`${range.fromDay}T00:00:00`) : undefined;
      const to = range.toDay ? new Date(`${range.toDay}T23:59:59.999`) : undefined;
      return { from: from?.toISOString(), to: to?.toISOString() };
    }
    default:
      return {};
  }
}

/** "Dec 5", or "Dec 5 ’25" when either end isn't in the current year. */
function customLabel({ fromDay, toDay }: DateRange): string {
  const thisYear = String(new Date().getFullYear());
  const withYear = [fromDay, toDay].some((d) => d && !d.startsWith(thisYear));
  const day = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('en', { month: 'short', day: 'numeric' }) + (withYear ? ` ’${iso.slice(2, 4)}` : '');
  if (fromDay && toDay) return fromDay === toDay ? day(fromDay) : `${day(fromDay)} – ${day(toDay)}`;
  if (fromDay) return `From ${day(fromDay)}`;
  return toDay ? `Until ${day(toDay)}` : 'Custom range';
}

const PANEL_WIDTH = 288;
const MARGIN = 8;

const dateInput =
  'h-10 w-full min-w-0 rounded-xl border border-border bg-surface px-2.5 text-[13px] text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20';

/**
 * Date filter: one control, the size of the selects beside it, that opens a panel with the presets
 * and the custom dates. The dates live in the panel, so choosing them never moves the toolbar, and
 * they are only applied (and the list only reloads) on Apply.
 */
export function DateRangeFilter({ value, onChange, label = 'Date' }: { value: DateRange; onChange: (range: DateRange) => void; label?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const fieldId = useId();
  const { mounted, state } = usePresence(isOpen, 140);

  const isCustom = draft.preset === 'custom';
  const backwards = Boolean(draft.fromDay && draft.toDay && draft.fromDay > draft.toDay);
  const canApply = Boolean(draft.fromDay || draft.toDay) && !backwards;
  const current = value.preset === 'custom' ? customLabel(value) : PRESETS.find((p) => p.value === value.preset)!.label;

  const close = useCallback((refocus: boolean) => {
    setIsOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  const apply = (range: DateRange) => {
    onChange(range);
    close(true);
  };

  /** Under the control, or above it when there is no room below; always inside the window. */
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    const rect = trigger.getBoundingClientRect();
    const height = panel.offsetHeight;
    const below = rect.bottom + 6;
    const top = below + height + MARGIN > window.innerHeight && rect.top - height - 6 >= MARGIN ? rect.top - height - 6 : below;
    const left = Math.max(MARGIN, Math.min(rect.left, window.innerWidth - PANEL_WIDTH - MARGIN));
    setPosition({ top: Math.max(MARGIN, Math.min(top, window.innerHeight - height - MARGIN)), left });
  }, []);

  // Before paint, and again when the custom fields change the panel's height.
  useLayoutEffect(() => {
    if (isOpen) place();
  }, [isOpen, isCustom, backwards, place]);

  useEffect(() => {
    if (!isOpen) return;
    panelRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) close(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close(true);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [isOpen, close, place]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setDraft(value);
          setIsOpen((open) => !open);
        }}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={`${label} range: ${current}`}
        className={cn(
          'focus-ring-custom focus-glow inline-flex h-9 min-w-36 items-center gap-2 whitespace-nowrap rounded-xl border bg-surface-elevated px-3 text-base font-medium text-foreground outline-none transition md:text-[13px]',
          isOpen ? 'border-accent' : 'border-border hover:border-border-strong',
        )}
      >
        <CalendarRange className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
        <span className="flex-1 text-left">{current}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-200', isOpen && 'rotate-180')} aria-hidden />
      </button>

      {mounted &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={`${label} range`}
            data-state={state}
            style={{ top: position?.top ?? 0, left: position?.left ?? 0, width: PANEL_WIDTH, visibility: position ? undefined : 'hidden' }}
            className="pres-menu fixed z-70 rounded-xl border border-border-strong bg-surface-elevated p-1.5"
          >
            {PRESETS.map((preset) => {
              const selected = draft.preset === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => (preset.value === 'custom' ? setDraft((d) => ({ ...d, preset: 'custom' })) : apply({ ...ALL_TIME, preset: preset.value }))}
                  className={cn(
                    'flex h-9 w-full items-center justify-between rounded-lg px-3 text-left text-[13px] font-medium outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-accent/40',
                    selected ? 'text-foreground' : 'text-foreground-soft',
                  )}
                >
                  {preset.label}
                  {selected && <Check className="h-4 w-4 text-accent" aria-hidden />}
                </button>
              );
            })}
            {isCustom && (
              <form
                className="animate-fade-in mt-1.5 flex flex-col gap-3 border-t border-border px-1.5 pb-1.5 pt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (canApply) apply(draft);
                }}
              >
                <div className="grid gap-2 md:grid-cols-2">
                  {(['fromDay', 'toDay'] as const).map((key) => (
                    <div key={key} className="min-w-0">
                      <label htmlFor={`${fieldId}-${key}`} className="mb-1 block text-xs font-medium text-muted">
                        {key === 'fromDay' ? 'From' : 'To'}
                      </label>
                      <input
                        id={`${fieldId}-${key}`}
                        type="date"
                        value={draft[key]}
                        onChange={(event) => setDraft((d) => ({ ...d, [key]: event.target.value }))}
                        aria-invalid={backwards || undefined}
                        className={dateInput}
                      />
                    </div>
                  ))}
                </div>
                {backwards && <p role="alert" className="text-xs text-danger">“From” must be on or before “To”.</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => close(true)}
                    className="h-9 rounded-xl px-3 text-[13px] font-medium text-muted outline-none transition hover:bg-surface-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent/40"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!canApply}
                    className="h-9 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-foreground outline-none transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Apply
                  </button>
                </div>
              </form>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
