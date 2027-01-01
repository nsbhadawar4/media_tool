import Link from 'next/link';
import { ArrowRight, Calculator } from 'lucide-react';

/** The dashboard's way into Smart Calculation. Shown only to those who can open it. */
export function CalculationsDashboardCard() {
  return (
    <section aria-labelledby="calculations-card" className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5 sm:flex-row sm:items-center sm:p-6">
      <span className="icon-tile flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border">
        <Calculator aria-hidden className="h-6 w-6" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="calculations-card" className="brand-title text-lg text-foreground">
          Smart Calculation
        </h2>
        <p className="mt-0.5 text-[15px] text-muted">Upload a bill or handwritten list and get the items and total automatically.</p>
      </div>
      <Link href="/calculations" className="btn-primary inline-flex min-h-12 shrink-0 items-center justify-center gap-2 px-6 text-[15px]">
        Start Calculation
        <ArrowRight aria-hidden className="h-4 w-4" />
      </Link>
    </section>
  );
}
