'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, ImageOff, Loader2, Plus, Upload, X } from 'lucide-react';
import { knowledgeApi, type ImageSuggestion, type KnowledgePicture } from '@/lib/api/knowledge';
import { resolveAssetUrl } from '@/lib/api/client';
import { MAX_PICTURES, addPicture, makeCover, pictureKey, removePicture, suggestionKey } from '@/lib/knowledge/pictures';
import { useDebounce } from '@/hooks/useDebounce';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/utils/cn';
import { ImageLightbox, type LightboxItem } from './ImageLightbox';

/** One row, never wrapping: six pictures in view on a desktop, fewer on narrower screens. */
const ROW = 'grid grid-flow-col gap-3 p-px auto-cols-[calc((100%-0.75rem)/2)] sm:auto-cols-[calc((100%-1.5rem)/3)] lg:auto-cols-[calc((100%-2.25rem)/4)] xl:auto-cols-[calc((100%-3.75rem)/6)]';
const EMPTY = 'flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted';
const BADGE = 'inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition';

const asItem = (s: ImageSuggestion): LightboxItem => ({ key: suggestionKey(s), title: s.title, src: s.imageUrl, thumb: s.thumbnailUrl, credit: creditOf(s) });
const creditOf = (s: ImageSuggestion) => ({ provider: s.provider, author: s.author, license: s.license, licenseUrl: s.licenseUrl, sourceUrl: s.sourceUrl });

/**
 * The article's pictures, right below the title: a dozen matched to it (searched by our server at a
 * freely licensed provider, once the title settles), and uploads. Up to four can be selected, the first
 * being the cover. Selecting one makes the server copy it here, with its author, licence and source page;
 * a click on a picture shows it large.
 */
export function ImagePicker({
  title,
  settled,
  browsing,
  value,
  onChange,
  onAdding,
  notify,
}: {
  title: string;
  /** A title taken from the suggestions: final, so its pictures are searched at once. */
  settled: string;
  /** Title suggestions are open: give the admin time to take one before searching for half a title. */
  browsing: boolean;
  value: KnowledgePicture[];
  onChange: (update: (pictures: KnowledgePicture[]) => KnowledgePicture[]) => void;
  /** How many pictures are still being copied (saving waits for them). */
  onAdding: (count: number) => void;
  notify: (m: string, kind?: 'error') => void;
}) {
  const [adding, setAdding] = useState<string[]>([]);
  const [viewer, setViewer] = useState<{ items: LightboxItem[]; start: number } | null>(null);
  const closeViewer = useCallback(() => setViewer(null), []);
  /** Pictures already copied here, so one that is deselected and selected again isn't copied twice. */
  const copied = useRef(new Map<string, KnowledgePicture>());
  /** Those that came with the saved article, perhaps smaller than what is kept now: chosen again, they are copied afresh. */
  const older = useRef(new Set<string>());
  /** What is being copied right now — ahead of the next render, so quick clicks can't pass the limit. */
  const pending = useRef(new Set<string>());
  const fileRef = useRef<HTMLInputElement>(null);

  const typed = title.trim().replace(/\s+/g, ' ').slice(0, 120);
  const paused = useDebounce(typed, browsing ? 3000 : 700);
  const query = settled === typed ? typed : paused;
  const suggestions = useQuery({
    queryKey: ['admin', 'knowledge', 'image-suggestions', query],
    queryFn: async ({ signal }) => (await knowledgeApi.imageSuggestions(query, signal)).data,
    enabled: query.length >= 3,
    staleTime: 30 * 60_000,
    retry: false,
    // The provider limits how often it can be asked: when it says no, look again by itself.
    refetchInterval: (q) => (q.state.status === 'error' ? 8_000 : false),
  });
  const results = suggestions.data?.results ?? [];
  // A pause the provider asks for lasts a minute at most: until then this is still "searching".
  const waiting = suggestions.failureCount > 0 || suggestions.errorUpdateCount > 0;
  const retrying = !suggestions.data && waiting && suggestions.errorUpdateCount < 9;
  // Also while the admin is still typing a different title: what is shown belongs to the old one.
  const searching = typed.length >= 3 && (typed !== query || suggestions.isLoading || retrying);

  const taken = value.length + adding.length;
  const full = taken >= MAX_PICTURES;
  const stateOf = (key: string) => (value.some((p) => pictureKey(p) === key) ? 'selected' : adding.includes(key) ? 'adding' : full ? 'full' : 'free');

  const track = (key: string, on: boolean) => {
    if (on) pending.current.add(key);
    else pending.current.delete(key);
    setAdding([...pending.current]);
    onAdding(pending.current.size);
  };
  const store = async (key: string, run: () => Promise<{ data: { url: string } }>, credit: KnowledgePicture['credit']) => {
    if (pending.current.has(key)) return;
    if (value.length + pending.current.size >= MAX_PICTURES) return notify(`You can select up to ${MAX_PICTURES} images`, 'error');
    track(key, true);
    try {
      const { data } = await run();
      const picture = { url: data.url, alt: typed, credit };
      copied.current.set(key, picture);
      older.current.delete(key);
      onChange((list) => addPicture(list, picture));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'That picture could not be added', 'error');
    } finally {
      track(key, false);
    }
  };
  const toggle = (key: string) => {
    const selected = value.find((p) => pictureKey(p) === key);
    if (selected) {
      if (!copied.current.has(key)) older.current.add(key);
      copied.current.set(key, selected);
      return onChange((list) => removePicture(list, key));
    }
    const known = copied.current.get(key);
    const s = results.find((r) => suggestionKey(r) === key);
    if (known && !full && !(s && older.current.has(key))) return onChange((list) => addPicture(list, known));
    if (s) void store(key, () => knowledgeApi.importImage(s.imageUrl, s.provider), creditOf(s));
  };
  const upload = (file: File) => {
    if (file.size > 8 * 1024 * 1024) return notify('That image is larger than 8 MB', 'error');
    void store('upload', () => knowledgeApi.uploadImage(file), null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id="ka-images" className="text-[13px] font-medium text-foreground-soft">
          Suggested Images <span className="font-normal text-muted">— select up to {MAX_PICTURES} images</span>
        </h3>
        {results.length > 0 && !searching && <p className="text-xs text-subtle">From {[...new Set(results.map((s) => s.provider))].join(' and ')} · free to use with credit</p>}
      </div>

      {typed.length < 3 ? (
        <p className={EMPTY}>Type the title above — matching images appear here.</p>
      ) : searching ? (
        <div role="status" aria-label="Searching for images">
          <div className={cn(ROW, 'overflow-hidden')}>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="aspect-[4/3] w-full rounded-xl" />
            ))}
          </div>
          {typed === query && retrying && <p className="mt-2 text-xs text-muted">Still finding images — this can take up to a minute.</p>}
        </div>
      ) : suggestions.isError ? (
        <div className={EMPTY}>
          <ImageOff aria-hidden className="h-5 w-5" />
          <p>Image suggestions are busy right now — trying again shortly. You can also upload your own image.</p>
          <Button size="sm" variant="secondary" onClick={() => void suggestions.refetch()} isLoading={suggestions.isFetching}>
            Try now
          </Button>
        </div>
      ) : !results.length ? (
        <p className={EMPTY}>No matching images for “{query}”. Try a more specific title, or upload your own.</p>
      ) : (
        <Slider key={query} labelledBy="ka-images">
          {results.map((s, i) => {
            const key = suggestionKey(s);
            const state = stateOf(key);
            const chosen = state === 'selected' || state === 'adding';
            return (
              <li key={s.id} className={cn('group relative aspect-[4/3] snap-start overflow-hidden rounded-xl border-2 bg-surface-hover transition', chosen ? 'border-accent!' : 'border-transparent! ring-1 ring-border hover:ring-border-strong')}>
                <button
                  type="button"
                  onClick={() => setViewer({ items: results.map(asItem), start: i })}
                  aria-label={`View ${s.title} larger`}
                  title={[s.title, s.author, s.license].filter(Boolean).join(' · ')}
                  className="absolute inset-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                >
                  <Thumbnail suggestion={s} dimmed={state === 'full'} />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/80 to-transparent px-2.5 pb-2 pt-6 text-left text-xs font-medium text-white">{s.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggle(key)}
                  disabled={state === 'adding' || state === 'full'}
                  aria-pressed={state === 'selected'}
                  aria-label={state === 'full' ? `Maximum ${MAX_PICTURES} selected` : `Select ${s.title}`}
                  title={state === 'full' ? `Maximum ${MAX_PICTURES} selected — remove one first` : undefined}
                  className={cn(BADGE, 'absolute right-1.5 top-1.5 text-white disabled:cursor-not-allowed', chosen ? 'bg-accent' : 'bg-black/60 backdrop-blur-sm hover:bg-black/80', state === 'full' && 'opacity-60')}
                >
                  {state === 'adding' ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : state === 'selected' ? <Check aria-hidden className="h-3.5 w-3.5" /> : <Plus aria-hidden className="h-3.5 w-3.5" />}
                  {state === 'adding' ? 'Adding…' : state === 'selected' ? 'Selected' : 'Select'}
                </button>
              </li>
            );
          })}
        </Slider>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" className="text-sm font-medium text-foreground">
          Selected: <span className="tabular-nums">{value.length} / {MAX_PICTURES}</span>
          {value.length >= MAX_PICTURES && <span className="font-normal text-muted"> — maximum {MAX_PICTURES} selected</span>}
        </p>
        <Button variant="secondary" size="sm" className="h-9" onClick={() => fileRef.current?.click()} isLoading={adding.includes('upload')} disabled={full}>
          {!adding.includes('upload') && <Upload aria-hidden className="h-4 w-4" />} Upload your own image
        </Button>
        <input
          ref={fileRef}
          type="file"
          aria-label="Upload your own image"
          tabIndex={-1}
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) upload(file);
          }}
        />
      </div>

      {value.length > 0 && (
        <ul aria-label="Selected images" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {value.map((p, i) => {
            const key = pictureKey(p);
            const name = `image ${i + 1}`;
            return (
              <li key={key} className="min-w-0">
                <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-border bg-surface-hover">
                  <button
                    type="button"
                    aria-label={`View selected ${name} larger`}
                    onClick={() => setViewer({ items: value.map((v, n) => ({ key: pictureKey(v), title: v.alt || `Image ${n + 1}`, src: resolveAssetUrl(v.url) ?? v.url, thumb: resolveAssetUrl(v.url) ?? v.url, credit: v.credit })), start: i })}
                    className="absolute inset-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a chosen picture */}
                    <img src={resolveAssetUrl(p.url)} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  </button>
                  {i === 0 && <span className={cn(BADGE, 'pointer-events-none absolute left-1.5 top-1.5 h-7 bg-black/65 text-white')}>Cover</span>}
                  <button type="button" aria-label={`Remove ${name}`} title="Remove" onClick={() => toggle(key)} className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-lg bg-black/65 text-white transition hover:bg-danger">
                    <X aria-hidden className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 truncate text-xs text-muted" title={p.credit ? [p.credit.author, p.credit.license].filter(Boolean).join(' · ') : undefined}>
                  {p.credit ? [p.credit.author || 'Unknown author', p.credit.license].filter(Boolean).join(' · ') : 'Your own image'}
                </p>
                {i > 0 && (
                  <button type="button" onClick={() => onChange((list) => makeCover(list, key))} aria-label={`Use ${name} as the cover`} className="py-1 text-xs font-medium text-accent-2 hover:underline">
                    Use as cover
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {viewer && <ImageLightbox items={viewer.items} start={viewer.start} onClose={closeViewer} stateOf={stateOf} onToggle={toggle} count={value.length} max={MAX_PICTURES} />}
    </div>
  );
}

/** A single row that slides a full view at a time with its buttons, and by swipe or trackpad. */
function Slider({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const [can, setCan] = useState({ prev: false, next: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const prev = el.scrollLeft > 4;
    const next = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setCan((c) => (c.prev === prev && c.next === next ? c : { prev, next }));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);
  const slide = (direction: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: direction * (el.clientWidth + gap), behavior: still ? 'auto' : 'smooth' });
  };
  const button = 'absolute top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface text-foreground shadow-card transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-0';
  return (
    <div className="relative">
      <ul ref={ref} onScroll={measure} aria-labelledby={labelledBy} className={cn(ROW, '[scrollbar-width:none]! [&::-webkit-scrollbar]:hidden! snap-x snap-mandatory scroll-px-px overflow-x-auto overscroll-x-contain')}>
        {children}
      </ul>
      <button type="button" aria-label="Previous images" onClick={() => slide(-1)} disabled={!can.prev} className={cn(button, 'left-1 sm:-left-4')}>
        <ChevronLeft aria-hidden className="h-5 w-5" />
      </button>
      <button type="button" aria-label="Next images" onClick={() => slide(1)} disabled={!can.next} className={cn(button, 'right-1 sm:-right-4')}>
        <ChevronRight aria-hidden className="h-5 w-5" />
      </button>
    </div>
  );
}

/** A suggestion's preview. A dozen asked for at once may see one turned away: it is asked for again. */
function Thumbnail({ suggestion: s, dimmed }: { suggestion: ImageSuggestion; dimmed: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!failed || attempt >= 3) return;
    const timer = setTimeout(() => (setFailed(false), setAttempt((n) => n + 1)), 1500 * (attempt + 1));
    return () => clearTimeout(timer);
  }, [failed, attempt]);
  if (failed) return <span className="absolute inset-0 flex items-center justify-center text-muted">{attempt < 3 ? <Loader2 aria-hidden className="h-5 w-5 animate-spin" /> : <ImageOff aria-hidden className="h-5 w-5" />}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- provider thumbnail
    <img
      key={attempt}
      src={s.thumbnailUrl}
      srcSet={s.thumbnailSrcSet || undefined}
      sizes="(min-width: 1024px) 220px, (min-width: 640px) 32vw, 48vw"
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn('absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]', dimmed && 'opacity-45')}
    />
  );
}
