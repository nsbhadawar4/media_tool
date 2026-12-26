'use client';

import dynamic from 'next/dynamic';
import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { knowledgeApi, type KnowledgePlace, type LocationSuggestion } from '@/lib/api/knowledge';
import { useDebounce } from '@/hooks/useDebounce';
import { useDismiss } from '@/hooks/useDismiss';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/utils/cn';
import { POPOVER, opensUp } from './popover';

// Leaflet needs a browser, and only this form needs Leaflet.
const LocationMap = dynamic(() => import('./LocationMap'), { ssr: false, loading: () => <Skeleton className="h-full w-full" /> });

interface Location {
  location: string;
  place: KnowledgePlace | null;
}

/**
 * Where it happened: type a few letters, choose a place, see it on the map. The article keeps the
 * place's name with its coordinates, region and country. Text that isn't chosen from the list is kept
 * too, as text ("Worldwide", a kingdom no map knows) — just without a map.
 */
export function LocationField({ id, value, onChange, invalid }: { id: string; value: Location; onChange: (next: Location) => void; invalid?: boolean }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [active, setActive] = useState(0);
  const field = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const typed = value.location.trim().replace(/\s+/g, ' ');
  const query = useDebounce(typed, 400);
  const search = useQuery({
    queryKey: ['knowledge-locations', query.toLowerCase()],
    queryFn: async ({ signal }) => (await knowledgeApi.locations(query, signal)).data,
    enabled: open && query.length >= 2 && !value.place,
    staleTime: 60 * 60_000,
    retry: false,
  });
  const waiting = typed !== query || search.isFetching;
  const results = typed.length >= 2 && typed === query ? (search.data?.results ?? []) : [];
  const showing = open && typed.length >= 2 && !value.place;

  const show = () => {
    setUp(opensUp(field.current, 340));
    setOpen(true);
  };
  const choose = (s: LocationSuggestion) => {
    onChange({ location: s.label, place: { latitude: s.latitude, longitude: s.longitude, region: s.region, country: s.country, bounds: s.bounds ?? [] } });
    setOpen(false);
  };

  return (
    <div className="space-y-3">
      <div ref={field} className="relative" onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
        <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={showing}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showing && results[active] ? `${listId}-${active}` : undefined}
          aria-invalid={invalid}
          value={value.location}
          maxLength={200}
          placeholder="Search a city, state, country or historical place…"
          onClick={show}
          // Changed text is no longer the chosen place: its position goes with it.
          onChange={(e) => (onChange({ location: e.target.value, place: null }), setActive(0), show())}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              if (!open) show();
              else if (results.length) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (showing && results[active]) choose(results[active]);
            }
          }}
          className="focus-glow h-11 w-full rounded-xl border border-border bg-surface-elevated pl-10 pr-11 text-sm text-foreground outline-none transition placeholder:text-muted/70 hover:border-border-strong"
        />
        {value.location && (
          <button type="button" aria-label="Clear location" onClick={() => (onChange({ location: '', place: null }), document.getElementById(id)?.focus())} className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground">
            <X aria-hidden className="h-4 w-4" />
          </button>
        )}

        {showing && (
          <div className={cn(POPOVER, 'inset-x-0 overflow-hidden', up ? 'bottom-full mb-1.5' : 'top-full mt-1.5')}>
            <ul id={listId} role="listbox" aria-label="Places" className="max-h-72 overflow-y-auto p-1">
              {results.map((s, i) => (
                <li
                  key={s.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  ref={(el) => {
                    if (i === active) el?.scrollIntoView({ block: 'nearest' });
                  }}
                  onPointerMove={() => i !== active && setActive(i)}
                  // Before the input loses focus.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(s)}
                  className={cn('flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5', i === active && 'bg-surface-hover')}
                >
                  <MapPin aria-hidden className="h-4 w-4 shrink-0 text-accent-2" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {s.name}
                      {s.alias && <span className="font-normal text-muted"> ({s.alias})</span>}
                    </span>
                    {s.label !== s.name && <span className="block truncate text-xs text-muted">{s.label.slice(s.name.length + 2)}</span>}
                  </span>
                </li>
              ))}
              {!results.length && (
                <li role="presentation" className="flex items-center gap-2 px-2.5 py-3 text-sm text-muted">
                  {waiting ? (
                    <>
                      <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Searching…
                    </>
                  ) : search.isError ? (
                    'Location search is not available right now. The text you typed will be saved.'
                  ) : (
                    'No places found. The text you typed will be saved.'
                  )}
                </li>
              )}
            </ul>
            <p className="border-t border-border px-3 py-1.5 text-[11px] text-subtle">Places from GeoNames and © OpenStreetMap contributors</p>
          </div>
        )}
      </div>

      {value.place ? (
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="relative isolate z-0 h-60 bg-surface-hover sm:h-72">
            <LocationMap name={value.location} place={value.place} />
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-border px-3.5 py-2 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <MapPin aria-hidden className="h-3.5 w-3.5 text-accent-2" /> {value.location}
            </span>
            <span className="tabular-nums">
              {value.place.latitude.toFixed(4)}, {value.place.longitude.toFixed(4)}
            </span>
          </p>
        </div>
      ) : (
        <p className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted">
          <MapPin aria-hidden className="h-4 w-4 shrink-0" /> Search and select a location to preview it on the map.
        </p>
      )}
    </div>
  );
}
