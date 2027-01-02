'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, FileWarning, Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatBytes } from '@/utils/format';
import { cn } from '@/utils/cn';
import type { Media } from '@/types/api';

interface ImageViewerModalProps {
  images: Media[];
  /** The image shown, in `images`. */
  index: number;
  /** Goes up by one for each Next and down for each Previous, without wrapping. */
  step: number;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_STEP = 0.5;
/** Slides kept on each side: two, so that one still gliding out on a quick second click isn't cut off. */
const SIDE_SLIDES = 2;
/** How far a finger or the mouse must pull to change the image. */
const SWIPE_DISTANCE = 60;

/**
 * Full-screen image viewer. It stays mounted from one image to the next: the images sit side by side
 * and slide, so the backdrop and the controls never flicker.
 */
export function ImageViewerModal({ images, index, step, onClose, onNext, onPrev }: ImageViewerModalProps) {
  const media = images[index]!;
  const total = images.length;
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  /** How far the row of images is being pulled sideways. */
  const [pull, setPull] = useState(0);

  // Each image opens fitted to the screen.
  const [shownStep, setShownStep] = useState(step);
  if (shownStep !== step) {
    setShownStep(step);
    setZoom(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
  }

  const dragState = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isZoomed = zoom > MIN_ZOOM;

  const zoomTo = useCallback((next: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(next.toFixed(2))));
    setZoom(clamped);
    // Re-centre when returning to fit, otherwise the image can be panned off-screen.
    if (clamped === MIN_ZOOM) setOffset({ x: 0, y: 0 });
  }, []);

  const zoomIn = useCallback(() => zoomTo(zoom + ZOOM_STEP), [zoom, zoomTo]);
  const zoomOut = useCallback(() => zoomTo(zoom - ZOOM_STEP), [zoom, zoomTo]);
  const resetZoom = useCallback(() => zoomTo(MIN_ZOOM), [zoomTo]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      switch (event.key) {
        case 'Escape':
          onClose();
          break;
        case 'ArrowRight':
          onNext();
          break;
        case 'ArrowLeft':
          onPrev();
          break;
        case '+':
        case '=':
          zoomIn();
          break;
        case '-':
          zoomOut();
          break;
        case '0':
          resetZoom();
          break;
        default:
          break;
      }
    };

    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [onClose, onNext, onPrev, zoomIn, zoomOut, resetZoom]);

  // Zoomed in, dragging moves the image; otherwise it pulls the row towards the next or previous one.
  // The pointer is captured, so this goes on when it leaves the image.
  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (!isZoomed && total < 2)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = { startX: event.clientX, startY: event.clientY, originX: offset.x, originY: offset.y };
    setIsDragging(true);
  };
  const drag = (event: ReactPointerEvent) => {
    const from = dragState.current;
    if (!from) return;
    const x = event.clientX - from.startX;
    if (isZoomed) setOffset({ x: from.originX + x, y: from.originY + (event.clientY - from.startY) });
    else setPull(x);
  };
  const endDrag = (cancelled: boolean) => {
    if (!dragState.current) return;
    dragState.current = null;
    setIsDragging(false);
    setPull(0);
    if (cancelled || isZoomed) return;
    if (pull <= -SWIPE_DISTANCE) onNext();
    else if (pull >= SWIPE_DISTANCE) onPrev();
  };

  // Wheel/trackpad zoom. Registered manually because React's synthetic wheel handler is
  // passive, and a passive listener cannot preventDefault the page scroll behind the modal.
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom((current) => {
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current - event.deltaY * 0.0025 * current));
        if (next === MIN_ZOOM) setOffset({ x: 0, y: 0 });
        return next;
      });
    };

    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => stage.removeEventListener('wheel', handleWheel);
  }, []);

  if (typeof document === 'undefined') return null;

  const slides = total > 1 ? Array.from({ length: SIDE_SLIDES * 2 + 1 }, (_, i) => i - SIDE_SLIDES) : [0];

  return createPortal(
    // A modal for assistive technology too, named after the file it shows.
    <div role="dialog" aria-modal="true" aria-label={`Preview of ${media.originalName}`} className="app-safe-bottom animate-fade-in fixed inset-0 z-60 flex flex-col bg-black/95">
      <header className="flex items-center justify-between gap-4 px-4 py-3 text-white sm:px-6">
        <div className="min-w-0 text-sm">
          <p className="truncate font-medium">{media.originalName}</p>
          <p className="text-xs text-white/60">
            {total > 0 && (
              <span className="tabular-nums">
                {index + 1} / {total}
              </span>
            )}
            <span className="mx-1.5">·</span>
            {formatBytes(media.size)}
            {media.width && media.height && (
              <>
                <span className="mx-1.5">·</span>
                <span className="tabular-nums">
                  {media.width} × {media.height}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <ViewerButton onClick={zoomOut} disabled={zoom <= MIN_ZOOM} label="Zoom out">
            <ZoomOut className="h-4.5 w-4.5" />
          </ViewerButton>
          <button
            type="button"
            onClick={resetZoom}
            disabled={!isZoomed}
            className="min-w-13 rounded-lg px-1.5 py-2 text-xs font-medium tabular-nums text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
            aria-label="Reset zoom"
          >
            {Math.round(zoom * 100)}%
          </button>
          <ViewerButton onClick={zoomIn} disabled={zoom >= MAX_ZOOM} label="Zoom in">
            <ZoomIn className="h-4.5 w-4.5" />
          </ViewerButton>

          <span className="mx-1 h-5 w-px bg-white/20" />

          <ViewerButton onClick={() => window.open(media.viewUrl, '_blank')} label="Open original in a new tab">
            <Maximize2 className="h-4.5 w-4.5" />
          </ViewerButton>
          <a
            href={media.downloadUrl}
            className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
            aria-label="Download"
          >
            <Download className="h-4.5 w-4.5" />
          </a>
          <ViewerButton onClick={onClose} label="Close">
            <X className="h-4.5 w-4.5" />
          </ViewerButton>
        </div>
      </header>

      <div ref={stageRef} className="relative flex-1 overflow-hidden">
        <div
          onPointerDown={startDrag}
          onPointerMove={drag}
          onPointerUp={() => endDrag(false)}
          onPointerCancel={() => endDrag(true)}
          onDoubleClick={() => (isZoomed ? resetZoom() : zoomTo(2))}
          className={cn('absolute inset-0 touch-none select-none', isZoomed ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in')}
        >
          {slides.map((distance) => (
            <div
              // By place in the row, not by file: with two images the same one is on both sides.
              key={step + distance}
              aria-hidden={distance !== 0}
              className={cn(
                'absolute inset-0 px-4 pb-6 will-change-transform motion-reduce:transition-none',
                // Nothing lags behind the finger or the mouse.
                isDragging ? 'transition-none' : 'transition-transform duration-350 ease-(--ease-out)',
              )}
              style={{ transform: `translate3d(calc(${distance * 100}% + ${pull}px), 0, 0)` }}
            >
              <div
                className={cn('h-full w-full', isDragging ? 'transition-none' : 'transition-transform duration-200')}
                style={distance === 0 ? { transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` } : undefined}
              >
                <Slide media={images[(((index + distance) % total) + total) % total]!} near={Math.abs(distance) <= 1} />
              </div>
            </div>
          ))}
        </div>

        {total > 1 && (
          <>
            <NavButton side="left" onClick={onPrev} label="Previous image">
              <ChevronLeft className="h-5 w-5" />
            </NavButton>
            <NavButton side="right" onClick={onNext} label="Next image">
              <ChevronRight className="h-5 w-5" />
            </NavButton>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * One image, fitted to the screen and never larger than it is. Its small preview, already on the page
 * behind, fills the same frame until the full one is there, so a slide is never empty.
 */
function Slide({ media, near }: { media: Media; /** Shown or right beside it: worth loading in full. */ near: boolean }) {
  // Kept for as long as the slide lives: a refreshed list brings newly signed addresses for the same file.
  const [src, setSrc] = useState(near ? media.viewUrl : null);
  if (near && src === null) setSrc(media.viewUrl);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-white/70">
        <FileWarning className="h-10 w-10" strokeWidth={1.5} />
        <p className="text-sm font-medium text-white/90">File unavailable</p>
        <p className="max-w-xs text-xs">This image could not be loaded. Its stored file may be missing or damaged.</p>
      </div>
    );
  }

  const { width, height } = media;
  const isSized = Boolean(width && height);
  return (
    <div className="flex h-full w-full items-center justify-center [container-type:size]">
      <div className="relative" style={isSized ? { width: `min(100cqw, ${(100 * width!) / height!}cqh, ${width}px)`, aspectRatio: `${width} / ${height}` } : { width: '100%', height: '100%' }}>
        {/* Signed, access-controlled media URLs; next/image would add nothing but a
            remote-pattern allowlist to maintain. */}
        {isSized && media.thumbnailUrl && !isLoaded && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={media.thumbnailUrl} alt="" draggable={false} className="absolute inset-0 h-full w-full rounded-lg object-contain" />
        )}
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={media.originalName}
            draggable={false}
            onLoad={(event) => {
              // Shown once it can be painted at once, not halfway through a slide.
              void event.currentTarget.decode().catch(() => undefined).then(() => setIsLoaded(true));
            }}
            onError={() => {
              // The address may have run out; a newer one is tried before giving up.
              if (src !== media.viewUrl) setSrc(media.viewUrl);
              else setHasError(true);
            }}
            className={cn('absolute inset-0 h-full w-full rounded-lg', isSized ? 'object-contain' : 'object-scale-down', !isLoaded && 'opacity-0')}
          />
        )}
        {!isLoaded && (
          // Only after a moment: a quick load shows no spinner at all.
          <div className="absolute inset-0 flex items-center justify-center" style={{ animation: 'backdrop-in 0.2s ease-out 0.5s both' }}>
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
          </div>
        )}
      </div>
    </div>
  );
}

function ViewerButton({
  onClick,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function NavButton({
  side,
  onClick,
  label,
  children,
}: {
  side: 'left' | 'right';
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        'absolute top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/40 p-2.5 text-white transition-colors hover:bg-black/70',
        side === 'left' ? 'left-2 sm:left-4' : 'right-2 sm:right-4',
      )}
    >
      {children}
    </button>
  );
}
