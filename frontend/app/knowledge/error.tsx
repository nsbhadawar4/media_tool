'use client';

import { RefreshCw } from 'lucide-react';

/**
 * /knowledge/…: shown when the Knowledge Hub could not be read right now (the response carries a real
 * error status — see lib/server/contentErrors.ts). A missing article is a 404 instead (not-found.tsx).
 */
export default function HistoryError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-20">
      <div role="alert" className="max-w-md rounded-3xl border border-border bg-surface p-8 text-center shadow-card">
        <h1 className="text-xl font-semibold text-foreground">The Knowledge Hub is temporarily unavailable</h1>
        <p className="mt-2 text-sm text-muted">We could not load it just now. Please try again in a moment.</p>
        <button type="button" onClick={() => retry()} className="btn-primary mt-6 inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-accent-foreground">
          <RefreshCw aria-hidden className="h-4 w-4" />
          Try again
        </button>
      </div>
    </div>
  );
}
