'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, ExternalLink, Info, Power } from 'lucide-react';
import type { ManagedPage } from '@/lib/api/pages';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { formatDate, formatRelativeTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import { FALLBACK_PAGE_ICON, PAGE_ICONS } from './pageIcons';
import { pageOwner, sectionsOf, type PageOption } from './sectionRules';
import { DISABLE_NOTE, useManagedPages } from './useManagedPages';

/** Who a page is for, by age. Set by the app; switching a page never changes it. */
const AUDIENCE_LABELS: Record<ManagedPage['audience'], string> = { all: 'Everyone', adult: 'Aged 18 and over', minor: 'Under 18', admin: 'Administrators' };

const linkButton =
  'inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface-elevated px-4 text-sm font-medium text-foreground transition hover:border-border-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40';

/** The selected page: its address, its status, and what can be done with the page as a whole. */
export function PageCard({ option }: { option: PageOption }) {
  const { page } = option;
  // Games and Kid Games are switched in Manage Games; this only shows their state.
  const owner = page && pageOwner(page.pageKey);
  const [detailed, setDetailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { change } = useManagedPages({ onSettled: () => setConfirming(false) });
  const Icon = PAGE_ICONS[option.icon] ?? FALLBACK_PAGE_ICON;

  const request = (enabled: boolean) => {
    if (!page) return;
    if (enabled) change.mutate({ page, enabled });
    else setConfirming(true);
  };

  return (
    <section aria-label={`${option.title} page`} aria-busy={change.isPending} className="min-w-0 rounded-2xl border border-border bg-surface p-5 sm:p-6">
      <div className="flex min-w-0 items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent">
          <Icon className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <h2 className="min-w-0 break-words text-xl font-semibold tracking-tight text-foreground">{option.title}</h2>
            {page && (
              <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold', page.enabled ? 'border-success/30 bg-success/10 text-success' : 'border-danger/30 bg-danger/10 text-danger')}>
                <span aria-hidden className="h-2 w-2 rounded-full bg-current" />
                {page.enabled ? 'Enabled' : 'Disabled'}
              </span>
            )}
            {page?.audience === 'adult' && <Badge variant="accent">18+ only</Badge>}
            {page?.audience === 'minor' && <Badge variant="accent">Under 18 only</Badge>}
          </div>
          {page && <code className="mt-0.5 block truncate font-mono text-[13px] text-muted">{page.route}</code>}
          <p className="mt-2 text-sm text-foreground-soft">{option.description}</p>
          {!page && <p className="mt-1 text-[13px] text-muted">Not a page of its own, so only its {sectionsOf(option.key)?.plural ?? 'sections'} are switched.</p>}
        </div>
      </div>

      {page && !page.enabled && (
        <Notice>
          {owner ? `${page.title} is off, so users can’t open this page. Turn it on in ${owner.label}.` : 'Users can’t open this page, and none of its sections show. As an administrator you still can.'}
        </Notice>
      )}
      {page?.enabled && page.closedBy && <Notice>Closed for users while {page.closedBy} is disabled.</Notice>}

        <div className="mt-5 grid grid-cols-1 gap-2 border-t border-border pt-5 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap">
          {page && (
            <button type="button" className={linkButton} onClick={() => setDetailed(true)}>
              <Info className="h-4 w-4" aria-hidden />
              Page details
            </button>
          )}
          <a href={option.route} target="_blank" rel="noopener noreferrer" className={linkButton}>
            <ExternalLink className="h-4 w-4" aria-hidden />
            {page ? 'View page' : 'View website'}
          </a>
          {owner && (
            <Link href={owner.href} className="btn-primary inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium text-accent-foreground min-[420px]:col-span-2 sm:ml-auto">
              Open {owner.label}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
          {page &&
            !owner &&
            (page.enabled ? (
              <Button variant="danger" className="min-[420px]:col-span-2 sm:ml-auto" onClick={() => request(false)} disabled={change.isPending}>
                <Power className="h-4 w-4" aria-hidden />
                Disable page
              </Button>
            ) : (
              <Button className="min-[420px]:col-span-2 sm:ml-auto" onClick={() => request(true)} isLoading={change.isPending}>
                {!change.isPending && <Power className="h-4 w-4" aria-hidden />}
                Enable page
              </Button>
            ))}
        </div>

      {page && (
        <>
          <PageDetails page={page} open={detailed} onClose={() => setDetailed(false)} />
          <ConfirmDialog
            isOpen={confirming}
            onClose={() => !change.isPending && setConfirming(false)}
            onConfirm={() => change.mutate({ page, enabled: false })}
            title={`Disable ${page.title}?`}
            description={`${page.category === 'website' ? 'Visitors' : 'Users'} will no longer be able to access this page. ${DISABLE_NOTE[page.pageKey] ?? ''}`.trim()}
            confirmLabel="Disable page"
            isLoading={change.isPending}
          />
        </>
      )}
    </section>
  );
}

/** What an administrator would otherwise miss, because they can open a closed page themselves. */
function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-[13px] text-warning">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-52">{children}</p>
    </div>
  );
}

/** What the app stores about the page as a whole. */
function PageDetails({ page, open, onClose }: { page: ManagedPage; open: boolean; onClose: () => void }) {
  const details: Array<[string, ReactNode]> = [
    ['Address', <code key="a" className="break-all font-mono text-[13px]">{page.route}</code>],
    ['Available to', AUDIENCE_LABELS[page.audience]],
    ...(pageOwner(page.pageKey) ? [] : [[
      'Last changed',
      page.updatedBy ? (
        <>
          <time dateTime={page.updatedAt} title={formatDate(page.updatedAt)}>
            {formatRelativeTime(page.updatedAt)}
          </time>{' '}
          by {page.updatedBy.name || page.updatedBy.email || 'an administrator'}
        </>
      ) : (
        'Never'
      ),
    ] as [string, ReactNode]]),
  ];
  return (
    <Modal isOpen={open} onClose={onClose} title={`${page.title} page`}>
      <div className="flex flex-col gap-5">
        <dl className="divide-y divide-border text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 first:pt-0 last:pb-0">
              <dt className="text-muted">{label}</dt>
              <dd className="min-w-0 text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">The page’s name, address and audience are fixed by the app.</p>
        <div className="flex justify-end">
          <button type="button" className={linkButton} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
