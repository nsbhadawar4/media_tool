'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ExternalLink, ImageOff, Loader2, RefreshCw, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { knowledgeApi, type ImageSuggestion, type KnowledgeImageCredit } from '@/lib/api/knowledge';
import { ApiError, resolveAssetUrl } from '@/lib/api/client';
import { Input, Label } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/utils/cn';

interface Value {
  coverImage: string;
  imageAlt: string;
  imageCredit: KnowledgeImageCredit | null;
}

/**
 * The cover picture: upload one (re-encoded to WebP by the server), or pick from suggestions matched to
 * the article's title. Suggestions come from a licensed provider (Wikimedia Commons by default) through
 * our API; choosing one makes the server download and optimise it from the provider's own host and
 * keeps its author and licence as the picture's credit line. Preview, remove and alt text included.
 */
export function CoverImagePicker({ title, value, onChange, notify }: { title: string; value: Value; onChange: (update: (current: Value) => Value) => void; notify: (m: string, kind?: 'error') => void }) {
  const [uploading, setUploading] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);
  // The search follows the title as it is typed — until the admin types their own search words.
  const [ownQuery, setOwnQuery] = useState<string | null>(null);
  const query = ownQuery ?? title.trim();
  const [debounced, setDebounced] = useState(title.trim());
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 600);
    return () => clearTimeout(t);
  }, [query]);

  const suggestions = useQuery({
    queryKey: ['admin', 'knowledge', 'image-suggestions', debounced],
    queryFn: async ({ signal }) => (await knowledgeApi.imageSuggestions(debounced, signal)).data,
    enabled: debounced.length >= 2,
    staleTime: 10 * 60_000,
    retry: false,
  });

  const upload = async (file: File) => {
    if (file.size > 8 * 1024 * 1024) return notify('That image is larger than 8 MB', 'error');
    setUploading(true);
    try {
      const res = await knowledgeApi.uploadImage(file);
      // Applied to the latest values: alt text typed while the upload ran is kept.
      onChange((v) => ({ coverImage: res.data.url, imageAlt: v.imageAlt || title, imageCredit: null }));
      notify('Cover image uploaded');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const choose = async (s: ImageSuggestion) => {
    setImporting(s.id);
    try {
      const res = await knowledgeApi.importImage(s.imageUrl, s.provider);
      onChange((v) => ({
        coverImage: res.data.url,
        imageAlt: v.imageAlt || s.title || title,
        imageCredit: { provider: s.provider, author: s.author, license: s.license, licenseUrl: s.licenseUrl, sourceUrl: s.sourceUrl },
      }));
      notify('Cover image selected');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'That picture could not be added', 'error');
    } finally {
      setImporting(null);
    }
  };

  const unavailable = suggestions.error instanceof ApiError && suggestions.error.status === 503;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) void upload(f);
          }}
          className="relative flex aspect-[16/9] items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border-strong bg-surface"
        >
          {value.coverImage ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- preview of the stored cover */}
              <img src={resolveAssetUrl(value.coverImage)} alt={value.imageAlt} referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap justify-end gap-2 bg-linear-to-t from-black/70 to-transparent p-3">
                <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/90 px-3 text-xs font-semibold text-neutral-900 hover:bg-white">
                  <RefreshCw className="h-3.5 w-3.5" /> Replace
                </button>
                <button type="button" onClick={() => onChange((v) => ({ ...v, coverImage: '', imageCredit: null }))} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-danger px-3 text-xs font-semibold text-white hover:opacity-90">
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            </>
          ) : uploading ? (
            <div className="flex flex-col items-center gap-2 text-sm text-muted">
              <Loader2 className="h-6 w-6 animate-spin" /> Uploading…
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className="flex flex-col items-center gap-2 p-6 text-center text-sm text-muted hover:text-foreground">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-elevated text-accent-2">
                <Upload className="h-5 w-5" />
              </span>
              <span className="font-semibold text-foreground">Upload a cover image</span>
              <span className="text-xs">Drag & drop or click · JPG, PNG, WebP or GIF · up to 8 MB</span>
            </button>
          )}
          {uploading && value.coverImage && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
            </div>
          )}
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(e) => (e.target.files?.[0] && void upload(e.target.files[0]), (e.target.value = ''))} />
        </div>

        <div className="space-y-3">
          <div>
            <Label htmlFor="ka-alt">Alt text</Label>
            <Input id="ka-alt" value={value.imageAlt} onChange={(e) => {
              const imageAlt = e.target.value;
              onChange((v) => ({ ...v, imageAlt }));
            }} placeholder="What the picture shows, for screen readers" maxLength={300} />
            <p className="mt-1 text-xs text-subtle">Describe the picture briefly, e.g. “Soldiers landing on Omaha Beach, 1944”.</p>
          </div>
          {value.imageCredit && (
            <div className="rounded-xl border border-border bg-surface-hover/40 p-3 text-xs text-foreground-soft">
              <p className="font-semibold text-foreground">Credit (shown under the picture)</p>
              <p className="mt-1">
                {value.imageCredit.author || 'Unknown author'}
                {value.imageCredit.license && ` · ${value.imageCredit.license}`}
                {value.imageCredit.provider && ` · ${value.imageCredit.provider}`}
              </p>
              {value.imageCredit.sourceUrl && (
                <a href={value.imageCredit.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 font-medium text-accent-2 hover:underline">
                  View source & licence <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface-elevated/50 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Sparkles aria-hidden className="h-4 w-4 text-accent-2" />
            Suggested images
            {suggestions.data?.provider && <span className="text-xs font-normal text-muted">from {suggestions.data.provider} · freely licensed</span>}
          </p>
          <div className="relative sm:w-72">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setOwnQuery(e.target.value)}
              placeholder="Search pictures"
              aria-label="Search suggested pictures"
              className="h-9 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm text-foreground outline-none focus-glow"
            />
          </div>
        </div>

        <div className="mt-4">
          {debounced.length < 2 ? (
            <p className="rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-sm text-muted">Type the article title above — matching pictures appear here.</p>
          ) : suggestions.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="aspect-[4/3] w-full rounded-xl" />
              ))}
            </div>
          ) : suggestions.isError ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-sm text-muted">
              <ImageOff className="h-5 w-5" />
              {unavailable ? 'Image suggestions are unavailable right now. You can still upload your own picture.' : (suggestions.error as Error).message}
              <Button size="sm" variant="secondary" onClick={() => void suggestions.refetch()}>
                Try again
              </Button>
            </div>
          ) : !suggestions.data?.results.length ? (
            <p className="rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-sm text-muted">No pictures found for “{debounced}”. Try fewer or different words.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {suggestions.data.results.map((s) => {
                const busy = importing === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      disabled={Boolean(importing)}
                      onClick={() => void choose(s)}
                      aria-label={`Use “${s.title}” as the cover`}
                      className={cn('group relative block aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-surface text-left transition hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-wait', busy && 'ring-2 ring-accent')}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- provider thumbnail */}
                      <img src={s.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                      <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent p-2 pt-6">
                        <span className="line-clamp-1 text-[11px] font-medium text-white">{s.title}</span>
                        <span className="line-clamp-1 text-[10px] text-white/70">
                          {s.license || 'Licence on source page'}
                          {s.author && ` · ${s.author}`}
                        </span>
                      </span>
                      <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-semibold text-neutral-900">
                          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                          {busy ? 'Adding…' : 'Use this'}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-[11px] text-subtle">Chosen pictures are copied to this site with their author and licence, which are shown under the picture as the licence requires.</p>
        </div>
      </div>
    </div>
  );
}
