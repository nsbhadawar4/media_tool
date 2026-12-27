'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Spinner } from '@/components/ui/Spinner';
import { Toggle } from '@/components/ui/Toggle';
import { HIDE_WARNING, useManagedPages } from '@/components/admin/pages/useManagedPages';
import { cn } from '@/utils/cn';

/** The whole landing page on or off: the same switch as its row in Admin → Manage Pages. */
export function LandingPageSwitch() {
  const [confirming, setConfirming] = useState(false);
  const { list, change } = useManagedPages({ onSettled: () => setConfirming(false) });
  const page = list.data?.find((p) => p.pageKey === 'landing');
  if (list.isLoading) return <div role="status" aria-label="Loading" className="h-[74px] animate-pulse rounded-2xl border border-border bg-surface-hover" />;
  if (!page) {
    return (
      <p role="alert" className="rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-muted sm:px-5">
        The landing page’s visibility could not be loaded.{' '}
        <button type="button" onClick={() => void list.refetch()} className="font-semibold text-accent hover:underline">
          Try again
        </button>
      </p>
    );
  }
  const Icon = page.enabled ? Eye : EyeOff;
  return (
    <section
      aria-label="Landing page visibility"
      aria-busy={change.isPending}
      className={cn('flex min-w-0 items-center gap-3 rounded-2xl border px-4 py-3.5 sm:gap-4 sm:px-5', page.enabled ? 'border-border bg-surface' : 'border-warning/40 bg-warning/10')}
    >
      <span className={cn('hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border sm:flex', page.enabled ? 'border-success/30 bg-success/10 text-success' : 'border-warning/40 text-warning')}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold text-foreground">Landing page is {page.enabled ? 'visible' : 'hidden'}</h2>
        <p className="text-[13px] text-muted">
          {page.enabled ? 'Everyone who opens the website sees it.' : 'Visitors get the sign-in form, signed-in users their own area. Only administrators can still open it.'}
        </p>
      </div>
      <span aria-live="polite" className="shrink-0 text-xs font-medium text-muted">
        {change.isPending && (
          <span className="inline-flex items-center gap-1.5">
            <Spinner className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Updating…</span>
          </span>
        )}
      </span>
      <Toggle checked={page.enabled} onChange={(enabled) => (enabled ? change.mutate({ page, enabled }) : setConfirming(true))} label="Landing page visible" disabled={change.isPending} />
      <ConfirmDialog
        isOpen={confirming}
        onClose={() => !change.isPending && setConfirming(false)}
        onConfirm={() => change.mutate({ page, enabled: false })}
        title="Hide the landing page?"
        description={HIDE_WARNING.landing}
        confirmLabel="Hide page"
        isLoading={change.isPending}
      />
    </section>
  );
}
