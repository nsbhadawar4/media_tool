'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/utils/cn';
import { FALLBACK_PAGE_ICON, PAGE_ICONS } from './pageIcons';
import { searchPages, type PageOption } from './sectionRules';

/**
 * The page selector: a searchable combobox (WAI-ARIA combobox with a listbox). Closed, it names the
 * selected page; clicking it, typing or an arrow key opens the list. Arrow keys, Home and End move,
 * Enter selects, Escape closes.
 */
export function PageSelector({ options, selected, onSelect, disabled }: { options: readonly PageOption[]; selected: PageOption | null; onSelect: (key: string) => void; disabled?: boolean }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const results = searchPages(options, query);
  const groups = [...new Set(results.map((o) => o.group))];
  const optionId = (key: string) => `${id}-${key}`;
  const current = open ? results[active] : undefined;
  const Icon = selected ? (PAGE_ICONS[selected.icon] ?? FALLBACK_PAGE_ICON) : Search;

  const show = (index: number) => {
    setActive(index);
    const key = results[index]?.key;
    // After the list has rendered, when this is what opens it.
    if (key) requestAnimationFrame(() => document.getElementById(optionId(key))?.scrollIntoView({ block: 'nearest' }));
  };
  const start = () => {
    if (open || disabled) return;
    setQuery('');
    setOpen(true);
    const index = Math.max(0, options.findIndex((o) => o.key === selected?.key));
    setActive(index);
    const key = options[index]?.key;
    if (key) requestAnimationFrame(() => document.getElementById(optionId(key))?.scrollIntoView({ block: 'nearest' }));
  };
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const choose = (option: PageOption) => {
    close();
    onSelect(option.key);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return start();
      if (results.length) show((active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!open) start();
      else if (current) choose(current);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (open && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      if (results.length) show(e.key === 'Home' ? 0 : results.length - 1);
    }
  };

  return (
    <div className="relative w-full max-w-2xl" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && close()}>
      <label htmlFor={`${id}-input`} className="mb-2 block text-[13px] font-semibold text-foreground-soft">
        Select a page
      </label>
      <div
        className={cn(
          'flex h-14 cursor-text items-center gap-3 rounded-2xl border bg-surface pl-4 pr-2 transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20',
          open ? 'border-accent' : 'border-border-strong',
        )}
        onClick={() => {
          input.current?.focus();
          start();
        }}
      >
        {open ? <Search className="h-5 w-5 shrink-0 text-muted" aria-hidden /> : <Icon className={cn('h-5 w-5 shrink-0', selected ? 'text-accent' : 'text-muted')} aria-hidden />}
        <input
          ref={input}
          id={`${id}-input`}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={current ? optionId(current.key) : undefined}
          placeholder="Search or select a page…"
          value={open ? query : (selected?.title ?? '')}
          // Selected on focus, so typing replaces the page's name instead of adding to it.
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setOpen(true);
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-medium text-foreground outline-none placeholder:font-normal placeholder:text-muted"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            if (!open) return;
            e.stopPropagation();
            close();
          }}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-surface-hover hover:text-foreground"
        >
          <ChevronDown className={cn('h-5 w-5 transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      {open && (
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label="Pages"
          // Keeps the focus in the search field while the list is clicked or scrolled.
          onMouseDown={(e) => e.preventDefault()}
          className="app-scroll absolute inset-x-0 top-full z-30 mt-2 max-h-[min(26rem,55dvh)] overflow-y-auto rounded-2xl border border-border-strong bg-surface-elevated p-2"
        >
          {results.length === 0 && (
            <p role="status" className="px-3 py-6 text-center text-sm text-muted">
              No page matches “{query.trim()}”.
            </p>
          )}
          {groups.map((group) => (
            <div key={group} role="group" aria-label={group} className="not-first:mt-2">
              <p aria-hidden className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">
                {group}
              </p>
              {results.map((option, index) => {
                if (option.group !== group) return null;
                const OptionIcon = PAGE_ICONS[option.icon] ?? FALLBACK_PAGE_ICON;
                const isSelected = option.key === selected?.key;
                return (
                  <div
                    key={option.key}
                    id={optionId(option.key)}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => choose(option)}
                    onMouseMove={() => index !== active && setActive(index)}
                    className={cn('flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2', index === active && 'bg-accent/10')}
                  >
                    <OptionIcon className={cn('h-4 w-4 shrink-0', isSelected || index === active ? 'text-accent' : 'text-muted')} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-sm text-foreground', isSelected ? 'font-semibold' : 'font-medium')}>{option.title}</span>
                      {option.route && option.page && <span className="block truncate font-mono text-[11px] text-muted">{option.route}</span>}
                    </span>
                    {option.page && !option.page.enabled && <span className="shrink-0 rounded-md bg-danger/10 px-1.5 py-0.5 text-[11px] font-semibold text-danger">Disabled</span>}
                    {isSelected && <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
