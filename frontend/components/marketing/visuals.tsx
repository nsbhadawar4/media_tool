import { useId } from 'react';
import { cn } from '@/utils/cn';

/**
 * Illustrations for the public website, drawn with SVG and CSS in the app's own visual language
 * (no stock images, nothing to download). They are decorative: every caller marks them
 * aria-hidden, and nothing in them is data — no counts, no real files.
 */

/** Palettes for the illustrated "photos": sky top, sky bottom, sun, far hills, near hills. */
const SCENES = [
  ['#2e1065', '#c026d3', '#fde68a', '#581c87', '#1e1b4b'],
  ['#0c4a6e', '#38bdf8', '#fef9c3', '#0f766e', '#064e3b'],
  ['#7c2d12', '#fb923c', '#fff7ed', '#9a3412', '#431407'],
  ['#1e1b4b', '#6366f1', '#e0e7ff', '#312e81', '#0f0a2e'],
  ['#831843', '#f472b6', '#fdf2f8', '#9d174d', '#500724'],
  ['#14532d', '#4ade80', '#fefce8', '#166534', '#052e16'],
] as const;

/** A small landscape "photo": gradient sky, a sun and two layers of hills. */
export function PhotoArt({ scene = 0, className }: { scene?: number; className?: string }) {
  const [top, bottom, sun, far, near] = SCENES[scene % SCENES.length];
  // The sky is a CSS gradient (an SVG gradient would need an id, repeated wherever a scene is).
  return (
    <div aria-hidden className={cn('h-full w-full', className)} style={{ backgroundImage: `linear-gradient(180deg, ${top}, ${bottom})` }}>
      <svg viewBox="0 0 120 90" preserveAspectRatio="xMidYMid slice" className="block h-full w-full">
        <circle cx={30 + (scene % 3) * 28} cy="34" r="11" fill={sun} opacity="0.92" />
        <path d="M0 62 L22 46 L40 56 L62 38 L84 54 L104 44 L120 52 L120 90 L0 90 Z" fill={far} opacity="0.9" />
        <path d="M0 74 L18 64 L42 72 L66 60 L92 70 L120 62 L120 90 L0 90 Z" fill={near} />
      </svg>
    </div>
  );
}

/*
 * Detailed scenes for the Media section's collage. Each is drawn once on a page, so its gradient
 * ids are fixed (prefixed `ms-` so they never meet another illustration's).
 */
const SCENE_SVG = 'block h-full w-full';

/** Snow-capped mountains under a purple-to-orange sunset sky. */
export function MountainSunsetArt({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" className={cn(SCENE_SVG, className)}>
      <defs>
        <linearGradient id="ms-sun-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6d28d9" />
          <stop offset="0.45" stopColor="#c084fc" />
          <stop offset="0.8" stopColor="#fb923c" />
          <stop offset="1" stopColor="#fdba74" />
        </linearGradient>
        <linearGradient id="ms-sun-peak" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f97316" />
          <stop offset="0.5" stopColor="#be185d" />
          <stop offset="1" stopColor="#4c1d95" />
        </linearGradient>
        <linearGradient id="ms-sun-near" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b2a6b" />
          <stop offset="1" stopColor="#1e1b4b" />
        </linearGradient>
      </defs>
      <rect width="400" height="260" fill="url(#ms-sun-sky)" />
      <ellipse cx="90" cy="70" rx="70" ry="10" fill="#fdf4ff" opacity="0.25" />
      <ellipse cx="310" cy="50" rx="60" ry="8" fill="#fdf4ff" opacity="0.2" />
      <path d="M0 170 L60 130 L110 150 L160 110 L200 70 L235 105 L270 90 L320 130 L360 115 L400 140 L400 260 L0 260 Z" fill="url(#ms-sun-peak)" />
      <path d="M200 70 L184 86 L194 84 L200 92 L208 84 L218 90 Z" fill="#fff7ed" opacity="0.9" />
      <path d="M270 90 L260 100 L268 99 L274 104 L282 98 Z" fill="#fff7ed" opacity="0.75" />
      <path d="M0 200 L70 165 L130 185 L190 150 L250 180 L310 160 L400 190 L400 260 L0 260 Z" fill="#5b21b6" opacity="0.85" />
      <path d="M0 230 L80 205 L160 222 L240 200 L320 220 L400 210 L400 260 L0 260 Z" fill="url(#ms-sun-near)" />
    </svg>
  );
}

/** Green and violet northern lights over a dark ridge and a still lake. */
export function AuroraArt({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={cn(SCENE_SVG, className)}>
      <defs>
        <linearGradient id="hl-aurora-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1026" />
          <stop offset="1" stopColor="#1e1b4b" />
        </linearGradient>
        <linearGradient id="hl-aurora-band" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a78bfa" stopOpacity="0" />
          <stop offset="0.45" stopColor="#34d399" stopOpacity="0.85" />
          <stop offset="1" stopColor="#34d399" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill="url(#hl-aurora-sky)" />
      {[[30, 14], [80, 30], [140, 10], [200, 24], [260, 12], [300, 40], [110, 52], [240, 60]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1" fill="#ffffff" opacity="0.85" />
      ))}
      <path d="M-10 110 C 40 40, 90 70, 130 30 C 170 -5, 220 60, 260 20 C 290 0, 310 30, 330 20 L330 70 C 300 80, 280 60, 250 90 C 210 120, 170 70, 130 100 C 90 130, 40 90, -10 140 Z" fill="url(#hl-aurora-band)" />
      <path d="M40 120 C 80 70, 120 90, 160 60 C 200 30, 240 80, 300 50" stroke="#6ee7b7" strokeWidth="3" opacity="0.5" fill="none" />
      <path d="M0 140 L40 120 L70 132 L110 112 L150 130 L190 116 L230 132 L270 118 L320 134 L320 150 L0 150 Z" fill="#0f172a" />
      <rect y="150" width="320" height="30" fill="#111c3a" />
      <path d="M40 160 C 80 156, 120 164, 160 158 C 200 154, 240 162, 280 158" stroke="#34d399" strokeWidth="2" opacity="0.35" fill="none" />
    </svg>
  );
}

/** Graduation cap resting on a stack of books (decorative): the footer. Its ids are
 * per-instance, so it can appear twice on a page. */
export function GradCapBooksArt({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${name}-${uid}`;
  return (
    <svg viewBox="0 0 200 170" className={className} aria-hidden fill="none">
      <defs>
        <linearGradient id={id("ft-book")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: "var(--gc-1, #15803d)" }} />
          <stop offset="1" style={{ stopColor: "var(--gc-2, #22c55e)" }} />
        </linearGradient>
        <linearGradient id={id("ft-book-top")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--gc-3, #4ade80)" }} />
          <stop offset="1" style={{ stopColor: "var(--gc-4, #16a34a)" }} />
        </linearGradient>
        <linearGradient id={id("ft-cap")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--gc-3, #4ade80)" }} />
          <stop offset="1" style={{ stopColor: "var(--gc-1, #15803d)" }} />
        </linearGradient>
        <linearGradient id={id("ft-cap-side")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--gc-4, #16a34a)" }} />
          <stop offset="1" style={{ stopColor: "var(--gc-5, #14532d)" }} />
        </linearGradient>
        <radialGradient id={id("ft-glow")} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" style={{ stopColor: "var(--gc-2, #22c55e)" }} stopOpacity="0.45" />
          <stop offset="1" style={{ stopColor: "var(--gc-2, #22c55e)" }} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="150" rx="88" ry="16" fill={`url(#${id("ft-glow")})`} />
      {/* Bottom book */}
      <path d="M22 128 L100 146 L178 128 L178 142 L100 160 L22 142 Z" style={{ fill: "var(--gc-5, #14532d)" }} />
      <path d="M22 128 L100 146 L100 160 L22 142 Z" fill={`url(#${id("ft-book")})`} />
      <path d="M30 131 L100 147 L100 155 L30 139 Z" style={{ fill: "var(--gc-page, #f0fdf4)" }} opacity="0.92" />
      <path d="M22 128 L100 110 L178 128 L100 146 Z" fill={`url(#${id("ft-book-top")})`} />
      {/* Middle book */}
      <path d="M32 108 L100 124 L168 108 L168 121 L100 137 L32 121 Z" style={{ fill: "var(--gc-5, #14532d)" }} />
      <path d="M32 108 L100 124 L100 137 L32 121 Z" fill={`url(#${id("ft-book")})`} />
      <path d="M40 111 L100 125 L100 132 L40 118 Z" style={{ fill: "var(--gc-page, #f0fdf4)" }} opacity="0.92" />
      <path d="M32 108 L100 92 L168 108 L100 124 Z" fill={`url(#${id("ft-book-top")})`} />
      {/* Cap: crown */}
      <path d="M62 72 L62 94 Q100 112 138 94 L138 72 Z" fill={`url(#${id("ft-cap-side")})`} />
      {/* Cap: board */}
      <path d="M100 30 L180 60 L100 90 L20 60 Z" fill={`url(#${id("ft-cap")})`} />
      <path d="M20 60 L100 90 L180 60 L180 64 L100 94 L20 64 Z" style={{ fill: "var(--gc-6, #166534)" }} />
      {/* Tassel */}
      <circle cx="100" cy="60" r="5" style={{ fill: "var(--gc-tassel, #bbf7d0)" }} />
      <path d="M100 60 L160 70 L160 98" style={{ stroke: "var(--gc-tassel, #bbf7d0)" }} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="155" y="96" width="10" height="20" rx="4" style={{ fill: "var(--gc-tassel-2, #86efac)" }} />
    </svg>
  );
}
