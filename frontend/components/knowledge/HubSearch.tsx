'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Loader2, Search, X } from 'lucide-react';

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
      className="flex flex-col gap-3 sm:flex-row"
    >
      <div className="relative flex-1">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          type="search"
          name="q"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Search wars, events, people, places, songs…"
          aria-label="Search the Knowledge Hub"
          className="h-12 w-full rounded-2xl border border-border bg-surface-elevated pl-11 pr-11 text-[15px] text-foreground outline-none transition placeholder:text-muted/70 focus-glow hover:border-border-strong"
        />
        {pending ? (
          <Loader2 aria-hidden className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted" />
        ) : (
          value && (
            <button type="button" onClick={() => (setValue(''), go({ q: '' }))} aria-label="Clear search" className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          )
        )}
      </div>
      {category && <input type="hidden" name="category" value={category} />}
      <label className="relative sm:w-52">
        <span className="sr-only">Sort articles</span>
        <select
          name="sort"
          value={sort}
          onChange={(e) => go({ sort: e.target.value })}
          className="h-12 w-full appearance-none rounded-2xl border border-border bg-surface-elevated px-4 text-sm font-medium text-foreground outline-none transition focus-glow hover:border-border-strong"
        >
          <option value="latest">Latest added</option>
          <option value="newest-event">Event date — newest</option>
          <option value="oldest-event">Event date — oldest</option>
          <option value="title">Title A–Z</option>
        </select>
      </label>
    </form>
  );
}
