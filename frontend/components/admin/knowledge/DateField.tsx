'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useDismiss } from '@/hooks/useDismiss';
import { MAX_YEAR, MONTHS, addDays, addMonths, daysInMonth, displayDay, isDay, parseDay, partsOf, spokenDay, toDay, today, weeksOf, withSlashes } from '@/lib/knowledge/calendar';
import { cn } from '@/utils/cn';
import { POPOVER, opensUp } from './popover';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NAV = 'flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground';

/**
 * A date, typed (DD/MM/YYYY) or picked from a calendar that opens on a click anywhere in the field. Made
 * for history: the title of the calendar opens a year box and the months, so 1526 is as near as today.
 *
 * `value` is "YYYY-MM-DD" or empty; something unfinished is passed on as typed, for the form to report.
 * Keyboard: ↓ or the calendar button moves into the calendar; arrows move by day and week, Page Up/Down
 * by month (with Shift by year), Enter chooses, Escape closes.
 */
export function DateField({
  id,
  value,
  onChange,
  min,
  openAt,
  label,
  invalid,
  describedBy,
  onLeave,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Days before this one can't be picked. */
  min?: string;
  /** The day an empty field's calendar opens at (the start date, for an end date). */
  openAt?: string;
  label: string;
  invalid?: boolean;
  describedBy?: string;
  onLeave?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [choosingMonth, setChoosingMonth] = useState(false);
  /** The day the keyboard is on; its month is the one shown. */
  const [cursor, setCursor] = useState(today);
  const [yearText, setYearText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const focusDay = useRef(false);
  const field = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const { year, month } = partsOf(cursor);
  const now = today();

  // After the calendar shows the day the keyboard moved to, focus follows it.
  useEffect(() => {
    if (!focusDay.current || !open || choosingMonth) return;
    focusDay.current = false;
    table.current?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, open, choosingMonth]);

  const show = (intoCalendar = false) => {
    if (intoCalendar) focusDay.current = true;
    if (open) {
      // Already open: only the focus moves.
      if (intoCalendar) table.current?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)?.focus();
      return;
    }
    setCursor(isDay(value) ? value : openAt && isDay(openAt) ? openAt : now);
    setChoosingMonth(false);
    setUp(opensUp(field.current, 380));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    input.current?.focus();
  };
  const pick = (day: string) => {
    if (min && day < min) return;
    onChange(day);
    close();
  };
  const goTo = (y: number, m: number) => {
    const yy = Math.min(Math.max(y, 1), MAX_YEAR);
    setCursor(toDay(yy, m, Math.min(partsOf(cursor).day, daysInMonth(yy, m))));
  };

  const onDayKey = (e: KeyboardEvent) => {
    const weekday = new Date(`${cursor}T00:00:00Z`).getUTCDay();
    const next: Record<string, () => string> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      Home: () => addDays(cursor, -weekday),
      End: () => addDays(cursor, 6 - weekday),
      PageUp: () => addMonths(cursor, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(cursor, e.shiftKey ? 12 : 1),
    };
    if (!next[e.key]) return;
    e.preventDefault();
    focusDay.current = true;
    setCursor(next[e.key]());
  };

  return (
    <div
      ref={field}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          close();
        }
      }}
      onBlur={(e) => {
        // Tabbing out of the field and its calendar closes it; a click on empty space inside doesn't.
        if (!e.relatedTarget || e.currentTarget.contains(e.relatedTarget)) return;
        setOpen(false);
        onLeave?.();
      }}
    >
      <div
        onClick={() => (show(), input.current?.focus())}
        className="focus-glow flex h-11 cursor-pointer items-center rounded-xl border border-border bg-surface-elevated pr-1 transition hover:border-border-strong"
      >
        <input
          ref={input}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={displayDay(value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          role="combobox"
          aria-haspopup="dialog"
          aria-controls={`${id}-calendar`}
          aria-expanded={open}
          onChange={(e) => {
            const text = withSlashes(displayDay(value), e.target.value);
            const day = parseDay(text);
            onChange(day ?? text);
            if (day) setCursor(day);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              show(true);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              setOpen(false);
              onLeave?.();
            }
          }}
          className="h-full min-w-0 flex-1 cursor-pointer bg-transparent pl-3.5 text-sm tabular-nums text-foreground outline-none placeholder:text-muted/70"
        />
        <button type="button" aria-label={`Open calendar: ${label}`} onClick={(e) => (e.stopPropagation(), show(true))} className={NAV}>
          <CalendarDays aria-hidden className="h-[18px] w-[18px]" />
        </button>
      </div>

      {open && (
        <div id={`${id}-calendar`} role="dialog" aria-label={`${label}: calendar`} className={cn(POPOVER, 'left-0 w-[19.5rem] max-w-full p-3', up ? 'bottom-full mb-1.5' : 'top-full mt-1.5')}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label={choosingMonth ? 'Previous year' : 'Previous month'} onClick={() => (choosingMonth ? goTo(year - 1, month) : setCursor(addMonths(cursor, -1)))} className={NAV}>
              <ChevronLeft aria-hidden className="h-4 w-4" />
            </button>
            {choosingMonth ? (
              <label className="flex items-center gap-2 text-xs font-medium text-muted">
                Year
                <input
                  autoFocus
                  inputMode="numeric"
                  maxLength={4}
                  value={yearText || String(year)}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const text = e.target.value.replace(/\D/g, '');
                    setYearText(text);
                    if (Number(text) >= 1) goTo(Number(text), month);
                  }}
                  onBlur={() => setYearText('')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      focusDay.current = true;
                      setChoosingMonth(false);
                    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      setYearText('');
                      goTo(year + (e.key === 'ArrowUp' ? 1 : -1), month);
                    }
                  }}
                  className="h-9 w-20 rounded-lg border border-border bg-surface text-center text-sm font-semibold tabular-nums text-foreground outline-none focus-glow"
                />
              </label>
            ) : (
              <button type="button" onClick={() => setChoosingMonth(true)} aria-label={`${MONTHS[month - 1]} ${year}. Choose another month or year`} className="h-9 rounded-lg px-3 text-sm font-semibold text-foreground transition-colors hover:bg-surface-hover">
                <span aria-live="polite">
                  {MONTHS[month - 1]} {year}
                </span>
              </button>
            )}
            <button type="button" aria-label={choosingMonth ? 'Next year' : 'Next month'} onClick={() => (choosingMonth ? goTo(year + 1, month) : setCursor(addMonths(cursor, 1)))} className={NAV}>
              <ChevronRight aria-hidden className="h-4 w-4" />
            </button>
          </div>

          {choosingMonth ? (
            <div className="grid grid-cols-3 gap-1.5">
              {MONTHS.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  aria-label={`${name} ${year}`}
                  aria-pressed={i + 1 === month}
                  onClick={() => (goTo(year, i + 1), (focusDay.current = true), setChoosingMonth(false))}
                  className={cn('h-11 rounded-lg text-sm font-medium transition-colors', i + 1 === month ? 'bg-accent text-accent-foreground' : 'text-foreground-soft hover:bg-surface-hover hover:text-foreground')}
                >
                  {name.slice(0, 3)}
                </button>
              ))}
            </div>
          ) : (
            <table ref={table} role="grid" aria-label={`${MONTHS[month - 1]} ${year}`} className="w-full table-fixed border-collapse" onKeyDown={onDayKey}>
              <thead>
                <tr>
                  {WEEKDAYS.map((d) => (
                    <th key={d} scope="col" abbr={d} className="pb-1.5 text-[11px] font-medium text-subtle">
                      {d.slice(0, 3)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeksOf(year, month).map((week, w) => (
                  <tr key={w}>
                    {week.map((day, i) => {
                      if (!day) return <td key={i} />;
                      const selected = day === value;
                      const disabled = Boolean(min && day < min);
                      return (
                        <td key={i} aria-selected={selected} className="p-px text-center">
                          <button
                            type="button"
                            data-day={day}
                            tabIndex={day === cursor ? 0 : -1}
                            aria-label={`${spokenDay(day)}${day === now ? ', today' : ''}`}
                            aria-current={day === now ? 'date' : undefined}
                            aria-disabled={disabled}
                            onClick={() => pick(day)}
                            className={cn(
                              'inline-flex h-9 w-9 items-center justify-center rounded-lg text-[13px] tabular-nums transition-colors',
                              selected ? 'bg-accent font-semibold text-accent-foreground' : disabled ? 'cursor-not-allowed text-subtle opacity-40' : 'text-foreground hover:bg-surface-hover',
                              day === now && !selected && 'font-semibold text-accent-2 ring-1 ring-inset ring-accent-2/50',
                            )}
                          >
                            {partsOf(day).day}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-xs font-medium">
            <button type="button" onClick={() => ((focusDay.current = true), setChoosingMonth(false), setCursor(now))} className="rounded-md px-2 py-1.5 text-accent-2 hover:bg-surface-hover">
              Go to today
            </button>
            {value && (
              <button type="button" onClick={() => (onChange(''), close())} className="rounded-md px-2 py-1.5 text-muted hover:bg-surface-hover hover:text-foreground">
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
