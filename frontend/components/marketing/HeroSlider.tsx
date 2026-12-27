'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface HeroSlide {
  /** Photo under public/images/hero. */
  image: string;
  alt: string;
  /** Mirror the photo so its subject sits on the right, away from the copy. */
  flip?: boolean;
  /** Where the photo is anchored when it is cropped ("60% 40%"). */
  focus?: string;
  eyebrow: string;
  title: string;
  /** The title's second line, in the brand blue. */
  highlight: string;
  description: string;
  primary: { href: string; label: string };
  secondary?: { href: string; label: string } | null;
  /** The white box in the bottom right: a label and up to three points. Left out, there is no box. */
  info?: { label: string; points: readonly string[] };
}

const INTERVAL_MS = 6500;

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-black/40';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

/** True while the user (OS setting or Settings → Preferences) asks for less motion. */
function prefersReducedMotion(): boolean {
  return document.documentElement.dataset.motion === 'reduce' || window.matchMedia(REDUCED_QUERY).matches;
}

function subscribeReducedMotion(onChange: () => void): () => void {
  const media = window.matchMedia(REDUCED_QUERY);
  media.addEventListener('change', onChange);
  // Settings → Preferences flips data-motion on <html>.
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  return () => {
    media.removeEventListener('change', onChange);
    observer.disconnect();
  };
}

/**
 * A page's first screen (Home, Contact): full-width photos that cross-fade on their own, each with its own
 * headline, text and buttons. It stops while hovered or focused, while the tab is hidden, when the
 * user pauses it, and never moves by itself for anyone who asks for reduced motion.
 */
export function HeroSlider({ slides }: { slides: readonly HeroSlide[] }) {
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const reduced = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const pointerStart = useRef<number | null>(null);

  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const running = count > 1 && !paused && !hovered && !focused && !hidden && !reduced;

  // A fresh timer for each slide, so a click on a dot gives the new slide its full time.
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => go(index + 1), INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [running, index, go]);

  if (count === 0) return null;

  return (
    <div
      className="mk-hs relative isolate overflow-hidden"
      aria-roledescription="carousel"
      aria-label="Highlights"
      data-running={running ? 'true' : 'false'}
      style={{ '--hs-interval': `${INTERVAL_MS}ms` } as CSSProperties}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse') pointerStart.current = e.clientX;
      }}
      onPointerUp={(e) => {
        const start = pointerStart.current;
        pointerStart.current = null;
        if (start === null) return;
        const dx = e.clientX - start;
        if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="grid h-full">
        {slides.map((slide, i) => {
          const active = i === index;
          const Heading = i === 0 ? 'h1' : 'h2';
          return (
            <div
              key={slide.image}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              aria-hidden={!active}
              inert={!active}
              data-active={active ? 'true' : 'false'}
              // Which way it waits off screen, for a page whose slides move sideways (contact.css).
              data-side={i < index ? 'before' : 'after'}
              className="mk-hs-slide relative h-full [grid-area:1/1]"
            >
              <div aria-hidden className="mk-hs-media absolute inset-0 overflow-hidden">
                <Image
                  src={slide.image}
                  alt=""
                  fill
                  // The banner is cropped to its height on a tall screen, so the picture is wider than the screen there.
                  sizes="(max-aspect-ratio: 16/9) 178vh, 100vw"
                  preload={i === 0}
                  quality={90}
                  className={cn('mk-hs-img object-cover', slide.flip && '-scale-x-100')}
                  style={slide.focus ? { objectPosition: slide.focus } : undefined}
                />
                <span className="mk-hs-shade absolute inset-0" />
              </div>
              <span className="sr-only">{slide.alt}</span>

              <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-center px-4 pb-24 pt-10 sm:px-6 lg:px-8 lg:pb-28">
                <div className="mk-hs-copy max-w-2xl text-center sm:text-left lg:max-w-none">
                  <p style={{ '--d': 0 } as CSSProperties} className="mk-hs-eyebrow mk-hs-in inline-flex items-center gap-3 text-[13px] font-bold uppercase tracking-[0.22em] sm:text-sm">
                    <span aria-hidden className="mk-hs-line h-0.5 w-10 shrink-0 rounded-full" />
                    {slide.eyebrow}
                  </p>
                  <Heading
                    style={{ '--d': 1 } as CSSProperties}
                    className="mk-hs-title mk-hs-in mt-5 text-[38px] font-extrabold uppercase leading-[1.05] tracking-[-0.01em] min-[400px]:text-[44px] sm:text-[52px] lg:text-[60px]"
                  >
                    <span className="block lg:whitespace-nowrap">{slide.title}</span>
                    <span className="mk-hs-hl block">{slide.highlight}</span>
                  </Heading>
                  <p style={{ '--d': 2 } as CSSProperties} className="mk-hs-desc mk-hs-in mx-auto mt-5 max-w-xl text-pretty text-base leading-relaxed sm:mx-0 sm:text-lg">
                    {slide.description}
                  </p>
                  <div style={{ '--d': 3 } as CSSProperties} className="mk-hs-in mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                    <Link
                      href={slide.primary.href}
                      className={cn('btn-primary group inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-7 text-sm font-semibold text-accent-foreground', focusRing)}
                    >
                      {slide.primary.label}
                      <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                    {slide.secondary && (
                      <Link href={slide.secondary.href} className={cn('mk-hs-ghost inline-flex min-h-12 items-center justify-center rounded-full px-7 text-sm font-semibold', focusRing)}>
                        {slide.secondary.label}
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              {/* The angled white box in the corner, like a caption for the photo. */}
              {slide.info && (
                <div className="mk-hs-info mk-hs-in absolute bottom-0 right-0 hidden md:block" style={{ '--d': 2 } as CSSProperties}>
                  <p className="mk-hs-info-label text-xs font-bold uppercase tracking-[0.2em]">{slide.info.label}</p>
                  <ul className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] font-semibold">
                    {slide.info.points.map((point, p) => (
                      <li key={point} className="flex items-center gap-3">
                        {p > 0 && <span aria-hidden className="mk-hs-sep h-4 w-px" />}
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-3 px-4 pb-8 sm:justify-start sm:px-6 lg:px-8 lg:pb-10">
            <button type="button" onClick={() => go(index - 1)} aria-label="Previous slide" className={cn('mk-hs-ctl pointer-events-auto', focusRing)}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <ul className="pointer-events-auto flex items-center gap-2" aria-label="Choose a slide">
              {slides.map((slide, i) => (
                <li key={slide.image}>
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-label={`Slide ${i + 1}: ${slide.title} ${slide.highlight}`}
                    aria-current={i === index ? 'true' : undefined}
                    className={cn('mk-hs-dot block', focusRing)}
                  >
                    <span className="mk-hs-dot-fill block h-full" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => go(index + 1)} aria-label="Next slide" className={cn('mk-hs-ctl pointer-events-auto', focusRing)}>
              <ChevronRight className="h-4 w-4" />
            </button>
            {!reduced && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
                className={cn('mk-hs-ctl pointer-events-auto', focusRing)}
              >
                {paused ? <Play className="h-3.5 w-3.5" fill="currentColor" /> : <Pause className="h-3.5 w-3.5" fill="currentColor" />}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
