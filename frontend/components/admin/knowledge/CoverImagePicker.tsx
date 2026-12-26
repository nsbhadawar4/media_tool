'use client';

import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ExternalLink, ImageOff, Loader2, Trash2, Upload } from 'lucide-react';
import { knowledgeApi, type ImageSuggestion, type KnowledgeImageCredit } from '@/lib/api/knowledge';
import { resolveAssetUrl } from '@/lib/api/client';
import { useDebounce } from '@/hooks/useDebounce';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/utils/cn';

interface Cover {
  coverImage: string;
  imageAlt: string;
  imageCredit: KnowledgeImageCredit | null;
}

const SUGGESTIONS = 4;
const GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4';
const EMPTY = 'flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted';

/**
 * The cover picture, right below the title: four pictures matched to the title (searched by our server
 * at a freely licensed provider, 700 ms after the last keystroke), or an upload. Choosing one makes the
 * server copy it here and keeps its author, licence and source page as the picture's credit line.
 */
export function CoverImagePicker({ title, value, onChange, notify }: { title: string; value: Cover; onChange: (cover: Cover) => void; notify: (m: string, kind?: 'error') => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typed = title.trim().replace(/\s+/g, ' ');
  const query = useDebounce(typed, 700);
  const ready = query.length >= 3;

  const suggestions = useQuery({
    queryKey: ['admin', 'knowledge', 'image-suggestions', query],
    queryFn: async ({ signal }) => (await knowledgeApi.imageSuggestions(query, signal)).data,
    enabled: ready,
    staleTime: 30 * 60_000,
    retry: false,
    // The provider limits how often it can be asked: when it says no, look again by itself.
    refetchInterval: (q) => (q.state.status === 'error' ? 30_000 : false),
  });
  const results = suggestions.data?.results.slice(0, SUGGESTIONS) ?? [];
  // Also while the admin is still typing a different title: what is shown belongs to the old one.
  const searching = typed.length >= 3 && (typed !== query || suggestions.isLoading);

  const store = async (key: string, run: () => Promise<{ data: { url: string } }>, credit: KnowledgeImageCredit | null) => {
    setBusy(key);
    try {
      const { data } = await run();
      onChange({ coverImage: data.url, imageAlt: typed, imageCredit: credit });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'That picture could not be added', 'error');
    } finally {
      setBusy(null);
    }
  };
  const choose = (s: ImageSuggestion) =>
    store(s.id, () => knowledgeApi.importImage(s.imageUrl, s.provider), { provider: s.provider, author: s.author, license: s.license, licenseUrl: s.licenseUrl, sourceUrl: s.sourceUrl });
  const upload = (file: File) => {
    if (file.size > 8 * 1024 * 1024) return notify('That image is larger than 8 MB', 'error');
    void store('upload', () => knowledgeApi.uploadImage(file), null);
  };
  const isSelected = (s: ImageSuggestion) => Boolean(value.coverImage && value.imageCredit?.sourceUrl && value.imageCredit.sourceUrl === s.sourceUrl);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id="ka-images" className="text-[13px] font-medium text-foreground-soft">
          Suggested Images
        </h3>
        {results.length > 0 && !searching && <p className="text-xs text-subtle">From {suggestions.data?.provider} · free to use with credit</p>}
      </div>

      {typed.length < 3 ? (
        <p className={EMPTY}>Type the title above — matching images appear here.</p>
      ) : searching ? (
        <div className={GRID} role="status" aria-label="Searching for images">
          {Array.from({ length: SUGGESTIONS }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/3] w-full rounded-xl" />
          ))}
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
        <ul aria-labelledby="ka-images" className={GRID}>
          {results.map((s) => {
            const selected = isSelected(s);
            const adding = busy === s.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => !selected && void choose(s)}
                  aria-pressed={selected}
                  aria-label={`${s.title}${selected ? ' (selected)' : ''}`}
                  title={[s.title, s.author, s.license].filter(Boolean).join(' · ')}
                  className={cn(
                    'relative block aspect-[4/3] w-full overflow-hidden rounded-xl border-2 bg-surface-hover text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-wait',
                    selected || adding ? 'border-danger!' : 'border-transparent! ring-1 ring-border hover:border-border-strong',
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- provider thumbnail */}
                  <img src={s.thumbnailUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/80 to-transparent px-2.5 pb-2 pt-6 text-xs font-medium text-white">{s.title}</span>
                  {(selected || adding) && (
                    <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-danger px-2 py-1 text-xs font-semibold text-white">
                      {adding ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : <Check aria-hidden className="h-3.5 w-3.5" />}
                      {adding ? 'Adding…' : 'Selected'}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {value.coverImage && (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- the chosen cover */}
            <img src={resolveAssetUrl(value.coverImage)} alt={value.imageAlt} referrerPolicy="no-referrer" className="h-14 w-20 shrink-0 rounded-lg border border-border object-cover" />
            <div className="min-w-0 text-xs text-muted">
              <p className="text-sm font-medium text-foreground">Cover image</p>
              {value.imageCredit ? (
                <a href={value.imageCredit.sourceUrl || undefined} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-foreground">
                  <span className="truncate">{[value.imageCredit.author || 'Unknown author', value.imageCredit.license].filter(Boolean).join(' · ')}</span>
                  <ExternalLink aria-hidden className="h-3 w-3 shrink-0" />
                </a>
              ) : (
                <p>Your own image</p>
              )}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" className="h-9" onClick={() => fileRef.current?.click()} isLoading={busy === 'upload'} disabled={Boolean(busy)}>
            {busy !== 'upload' && <Upload aria-hidden className="h-4 w-4" />} Upload your own image
          </Button>
          {value.coverImage && (
            <Button variant="ghost" size="sm" className="h-9 text-danger hover:bg-danger/10 hover:text-danger" onClick={() => onChange({ coverImage: '', imageAlt: '', imageCredit: null })} disabled={Boolean(busy)}>
              <Trash2 aria-hidden className="h-4 w-4" /> Remove image
            </Button>
          )}
        </div>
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
    </div>
  );
}
