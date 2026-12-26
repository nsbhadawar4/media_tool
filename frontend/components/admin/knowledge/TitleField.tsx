'use client';

import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Search } from 'lucide-react';
import { knowledgeApi } from '@/lib/api/knowledge';
import { useDebounce } from '@/hooks/useDebounce';
import { useDismiss } from '@/hooks/useDismiss';
import { Input } from '@/components/ui/Input';
import { cn } from '@/utils/cn';
import { POPOVER } from './popover';

const MIN = 3;

/**
 * The article's title, with the names of real subjects suggested while it is typed. A suggestion only
 * fills the field in (`onChoose`); anything else can be typed, and Enter keeps it as it is unless a
 * suggestion was reached with the arrow keys.
 */
export function TitleField({ id, value, onChange, onChoose, onBrowsing, invalid }: { id: string; value: string; onChange: (title: string) => void; onChoose: (title: string) => void; /** Whether suggestions are being shown: the title may well change. */ onBrowsing: (browsing: boolean) => void; invalid?: boolean }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const field = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const typed = value.trim().replace(/\s+/g, ' ').slice(0, 120);
  const query = useDebounce(typed, 400);
  const search = useQuery({
    queryKey: ['knowledge-titles', query.toLowerCase()],
    queryFn: async ({ signal }) => (await knowledgeApi.titleSuggestions(query, signal)).data,
    enabled: open && query.length >= MIN,
    staleTime: 60 * 60_000,
    retry: false,
  });
  const waiting = typed !== query || search.isFetching;
  const results = typed === query ? (search.data?.results ?? []) : [];
  const showing = open && typed.length >= MIN;

  useEffect(() => onBrowsing(showing), [onBrowsing, showing]);

  const choose = (title: string) => {
    onChoose(title);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div ref={field} className="relative" onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <Input
        id={id}
        role="combobox"
        autoComplete="off"
        aria-expanded={showing}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showing && results[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        value={value}
        maxLength={200}
        placeholder="Enter article title…"
        className="text-base font-medium"
        onChange={(e) => (onChange(e.target.value), setActive(-1), setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Tab') setOpen(false);
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!showing) setOpen(true);
            else if (results.length) setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % results.length : i <= 0 ? results.length - 1 : i - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (showing && results[active]) choose(results[active].title);
            else setOpen(false);
          }
        }}
      />
      {showing && (
        <div className={cn(POPOVER, 'inset-x-0 top-full mt-1.5 overflow-hidden')}>
          <ul id={listId} role="listbox" aria-label="Title suggestions" className="max-h-80 overflow-y-auto p-1">
            {results.map((s, i) => (
              <li
                key={s.title}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                ref={(el) => {
                  if (i === active) el?.scrollIntoView({ block: 'nearest' });
                }}
                onPointerMove={() => i !== active && setActive(i)}
                // Before the input loses focus.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(s.title)}
                className={cn('flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5', i === active && 'bg-surface-hover')}
              >
                <Search aria-hidden className="h-4 w-4 shrink-0 text-muted" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">{s.title}</span>
                  {s.description && <span className="block truncate text-xs text-muted">{s.description}</span>}
                </span>
              </li>
            ))}
            {!results.length && (
              <li role="presentation" className="flex items-center gap-2 px-2.5 py-3 text-sm text-muted">
                {waiting ? (
                  <>
                    <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Looking for titles…
                  </>
                ) : search.isError ? (
                  'Title suggestions are busy right now. You can keep your own title.'
                ) : (
                  'No suggestions found. You can keep your own title.'
                )}
              </li>
            )}
          </ul>
          {results.length > 0 && <p className="border-t border-border px-3 py-1.5 text-[11px] text-subtle">Subjects from {search.data?.provider}</p>}
        </div>
      )}
    </div>
  );
}
