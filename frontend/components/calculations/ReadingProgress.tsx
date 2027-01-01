import { Check } from 'lucide-react';
import { Spinner } from '@/components/ui/Spinner';
import type { Calculation } from '@/lib/api/calculations';
import { cn } from '@/utils/cn';

const STEPS = [
  { key: 'received', label: 'Photo received' },
  { key: 'reading', label: 'Reading items and prices' },
  { key: 'checking', label: 'Calculating total' },
] as const;

/** "Reading your bill…", following the steps the server reports. */
export function ReadingProgress({ calc }: { calc: Calculation }) {
  // The photo is here as soon as this shows; the step reported is the one being worked on.
  const current = Math.max(1, STEPS.findIndex((s) => s.key === calc.processing?.step));
  return (
    <section role="status" className="flex flex-col items-center rounded-3xl border border-border bg-surface px-6 py-12 text-center">
      <Spinner size="lg" />
      <h2 className="brand-title mt-5 text-2xl text-foreground">Reading your bill…</h2>
      <p className="mt-1.5 text-[15px] text-muted">This usually takes a few seconds. You can leave this page and come back.</p>
      <ol className="mt-7 w-full max-w-xs space-y-3 text-left text-base">
        {STEPS.map((step, i) => (
          <li key={step.key} className={cn('flex items-center gap-3', i <= current ? 'text-foreground' : 'text-muted')}>
            <span aria-hidden className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', i < current ? 'bg-success/15 text-success' : 'bg-surface-hover')}>
              {i < current ? <Check className="h-4 w-4" /> : i === current ? <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" /> : null}
            </span>
            {step.label}
            {i < current && <span className="sr-only">: done</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
