import { cn } from '@/utils/cn';

const SIZES = { md: 'h-7 w-7', lg: 'h-14 w-14' } as const;

/** The app's loader: a ring in the brand blue, the same everywhere a page or a panel is loading. */
export function Spinner({ size = 'md', className }: { size?: keyof typeof SIZES; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 48 48" fill="none" strokeWidth={4.5} className={cn('shrink-0 animate-spin text-accent', SIZES[size], className)}>
      <circle cx="24" cy="24" r="20" stroke="currentColor" className="opacity-20" />
      <path d="M24 4a20 20 0 0 1 20 20" stroke="currentColor" strokeLinecap="round" />
    </svg>
  );
}

/**
 * A page that is still loading: the large loader in the middle. `screen` is for when nothing else is on
 * screen yet (no sidebar or header); otherwise it is centred in the page's own area.
 */
export function FullPageSpinner({ screen = false, label = 'Loading…' }: { screen?: boolean; label?: string }) {
  return (
    <div role="status" className={cn('flex w-full items-center justify-center', screen ? 'min-h-dvh' : 'min-h-[calc(100dvh-13rem)]')}>
      <Spinner size="lg" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
