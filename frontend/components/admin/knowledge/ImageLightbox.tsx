'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, ExternalLink, ImageOff, Loader2, Plus, X } from 'lucide-react';
import type { KnowledgeImageCredit } from '@/lib/api/knowledge';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { cn } from '@/utils/cn';

export interface LightboxItem {
  key: string;
  title: string;
  /** The large picture. */
  src: string;
  /** Shown while the large one loads (already in the browser's cache). */
  thumb: string;
  credit: KnowledgeImageCredit | null;
}

const ARROW = 'absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface text-foreground shadow-card transition hover:bg-surface-hover';

/** The pictures one at a time, large, over the form: ← → or a swipe to browse, Escape to close. */
export function ImageLightbox({
  items,
  start,
  onClose,
  stateOf,
  onToggle,
  count,
  max,
}: {
  items: LightboxItem[];
  start: number;
  /** Must keep its identity between renders (focus is set up again when it changes). */
  onClose: () => void;
  stateOf: (key: string) => 'selected' | 'adding' | 'full' | 'free';
  onToggle: (key: string) => void;
  count: number;
  max: number;
}) {
  const [index, setIndex] = useState(start);
  const dialog = useRef<HTMLDivElement>(null);
  const touch = useRef<number | null>(null);
  useDialogBehavior(true, dialog, onClose);
  const total = items.length;
  const go = useCallback((by: number) => setIndex((i) => (i + by + total) % total), [total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go]);

  const item = items[index];
  const state = stateOf(item.key);
  const near = total > 1 ? [...new Set([(index + 1) % total, (index + total - 1) % total])] : [];

  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-label="Image preview" tabIndex={-1} className="app-safe-bottom animate-fade-in fixed inset-0 z-60 flex flex-col bg-background text-foreground outline-none">
      <header className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <p aria-live="polite" className="text-sm font-medium tabular-nums">
          {index + 1} / {total}
        </p>
        <div className="flex items-center gap-3">
          <p className="text-sm text-muted">
            Selected: <span className="font-medium tabular-nums text-foreground">{count} / {max}</span>
          </p>
          <button type="button" onClick={onClose} aria-label="Close preview" className="flex h-10 w-10 items-center justify-center rounded-lg text-muted transition hover:bg-surface-hover hover:text-foreground">
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div
        className="relative min-h-0 flex-1"
        onClick={(e) => e.target === e.currentTarget && onClose()}
        onTouchStart={(e) => (touch.current = e.touches.length === 1 ? e.touches[0].clientX : null)}
        onTouchEnd={(e) => {
          const moved = touch.current === null ? 0 : e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (total > 1 && Math.abs(moved) > 50) go(moved < 0 ? 1 : -1);
        }}
      >
        <Picture key={item.key} item={item} selected={state === 'selected'} />
        {total > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous image" className={cn(ARROW, 'left-2 sm:left-5')}>
              <ChevronLeft aria-hidden className="h-6 w-6" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next image" className={cn(ARROW, 'right-2 sm:right-5')}>
              <ChevronRight aria-hidden className="h-6 w-6" />
            </button>
          </>
        )}
      </div>

      <footer className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm font-medium">{item.title}</p>
          {item.credit && (
            <a href={item.credit.sourceUrl || undefined} target="_blank" rel="noopener noreferrer" className="mt-0.5 flex items-center gap-1 text-xs text-muted hover:text-foreground">
              <span className="truncate">{[item.credit.author || 'Unknown author', item.credit.license, item.credit.provider].filter(Boolean).join(' · ')}</span>
              <ExternalLink aria-hidden className="h-3 w-3 shrink-0" />
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={() => onToggle(item.key)}
          disabled={state === 'adding' || state === 'full'}
          aria-pressed={state === 'selected'}
          className={cn(
            'inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition disabled:cursor-not-allowed',
            state === 'full' ? 'bg-surface-hover text-muted' : state === 'free' ? 'border border-border bg-surface text-foreground shadow-card hover:border-border-strong hover:bg-surface-hover' : 'bg-accent text-accent-foreground hover:bg-accent-hover',
          )}
        >
          {state === 'adding' ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : state === 'selected' ? <Check aria-hidden className="h-4 w-4" /> : state === 'free' ? <Plus aria-hidden className="h-4 w-4" /> : null}
          {state === 'adding' ? 'Adding…' : state === 'selected' ? 'Selected — click to remove' : state === 'full' ? `Maximum ${max} selected` : 'Select this image'}
        </button>
      </footer>

      {/* The neighbours load ahead, so browsing doesn't wait. */}
      <div hidden>
        {near.map((i) => (
          // eslint-disable-next-line @next/next/no-img-element -- preload
          <img key={items[i].key} src={items[i].src} alt="" referrerPolicy="no-referrer" />
        ))}
      </div>
    </div>,
    document.body,
  );
}

/** One large picture; its preview stands in until it has loaded. */
function Picture({ item, selected }: { item: LightboxItem; selected: boolean }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-3 sm:px-20">
      {status !== 'ready' && (
        // eslint-disable-next-line @next/next/no-img-element -- provider thumbnail
        <img src={item.thumb} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-contain px-3 opacity-60 sm:px-20" />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element -- provider picture or our upload */}
      <img src={item.src} alt={item.title} referrerPolicy="no-referrer" onLoad={() => setStatus('ready')} onError={() => setStatus('failed')} className={cn('relative max-h-full max-w-full rounded-lg object-contain transition-opacity', status === 'ready' ? 'opacity-100' : 'opacity-0')} />
      {status === 'loading' && <Loader2 aria-label="Loading the large image" className="absolute h-9 w-9 animate-spin text-accent" />}
      {status === 'failed' && (
        <p role="alert" className="absolute flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm text-foreground shadow-card">
          <ImageOff aria-hidden className="h-4 w-4" /> The large image could not be loaded.
        </p>
      )}
      {selected && (
        <span className="absolute top-3 inline-flex items-center gap-1 rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground">
          <Check aria-hidden className="h-3.5 w-3.5" /> Selected
        </span>
      )}
    </div>
  );
}
