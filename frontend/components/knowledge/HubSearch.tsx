'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { ArrowUpDown, ChevronDown, Loader2, Search, X } from 'lucide-react';

/**
 * The Knowledge Hub's search and sort: typing updates the address (debounced) and the server renders
 * the matching page, so results are shareable links and work without this script too (the form submits).
 */
export function HubSearch({ q, sort, category }: { q: string; sort: string; category: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState(q);
  const [pending, startTransition] = useTransition();
  const first = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);

  // The address changed from elsewhere (a tag or category link, Back): follow it unless typing.
  useEffect(() => {
    if (document.activeElement !== inputRef.current) setValue(q);
  }, [q]);

  const go = (next: { q?: string; sort?: string }) => {
    const params = new URLSearchParams();
    const nq = next.q ?? value;
    const ns = next.sort ?? sort;
    if (nq.trim()) params.set('q', nq.trim());
    if (category) params.set('category', category);
    if (ns && ns !== 'latest') params.set('sort', ns);
    const qs = params.toString();
    startTransition(() => router.replace(`${pathname}${qs ? `?${qs}` : ''}`, { scroll: false }));
  };

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (value.trim() === q) return;
    const t = setTimeout(() => go({ q: value }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce on typing only
  }, [value]);

  return (
    <form
      role="search"
      action={pathname}
      onSubmit={(e) => {
        e.preventDefault();
        go({ q: value });
      }}
      className="kh-search flex flex-col rounded-2xl border bg-surface sm:flex-row sm:items-center sm:p-1.5"
    >
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-accent-2" />
        <input
          ref={inputRef}
          type="search"
          name="q"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Search events, people, places…"
          aria-label="Search the Knowledge Hub"
          className="h-13 w-full appearance-none bg-transparent pl-12 pr-11 text-base text-foreground outline-none placeholder:text-subtle [&::-webkit-search-cancel-button]:hidden"
        />
        {pending ? (
          <Loader2 aria-hidden className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted" />
        ) : (
          value && (
            <button type="button" onClick={() => (setValue(''), go({ q: '' }))} aria-label="Clear search" className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground">
              <X aria-hidden className="h-4 w-4" />
            </button>
          )
        )}
      </div>
      {category && <input type="hidden" name="category" value={category} />}
      <div className="flex items-center gap-1.5 border-t border-border p-1.5 sm:border-l sm:border-t-0 sm:p-0 sm:pl-1.5">
        <label className="relative min-w-0 flex-1 sm:w-48 sm:flex-none">
          <span className="sr-only">Sort articles</span>
          <ArrowUpDown aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <select
            name="sort"
            value={sort}
            onChange={(e) => go({ sort: e.target.value })}
            className="h-11 w-full cursor-pointer appearance-none truncate rounded-xl bg-transparent pl-9 pr-9 text-sm font-medium text-foreground outline-none hover:bg-surface-hover focus-visible:bg-surface-hover"
          >
            <option value="latest">Latest added</option>
            <option value="newest-event">Newest event</option>
            <option value="oldest-event">Oldest event</option>
            <option value="title">Title A–Z</option>
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        </label>
        <button type="submit" className="btn-primary h-11 shrink-0 rounded-xl px-5 text-sm font-semibold">
          Search
        </button>
      </div>
    </form>
  );
}
