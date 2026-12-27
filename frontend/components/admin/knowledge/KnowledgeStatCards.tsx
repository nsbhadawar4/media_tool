'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Archive, EyeOff, FileClock, Library, Send } from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi, type KnowledgeView } from '@/lib/api/knowledge';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/utils/cn';

/** The list, on one of its tabs; drafts have a page of their own. */
export const viewHref = (view: KnowledgeView) => (view === 'draft' ? '/admin/knowledge/drafts' : view === 'all' ? '/admin/knowledge' : `/admin/knowledge?view=${view}`);

export function useKnowledgeStats() {
  return useQuery({ queryKey: [...KNOWLEDGE_KEY, 'stats'], queryFn: async ({ signal }) => (await knowledgeApi.stats(signal)).data });
}

/**
 * Knowledge Hub figures, live from the database. Each one opens the list on its tab — on the Knowledge
 * Articles page (where `active` marks the open tab) and on the admin dashboard (with a `title`).
 */
export function KnowledgeStatCards({ title, active }: { title?: string; active?: KnowledgeView }) {
  const stats = useKnowledgeStats();
  const s = stats.data;
  if (stats.isError) return null;
  const cards = [
    { view: 'all', icon: Library, label: 'Total', value: s?.total, color: 'text-accent-2' },
    { view: 'published', icon: Send, label: 'Published', value: s?.published, color: 'text-success' },
    { view: 'draft', icon: FileClock, label: 'Drafts', value: s?.drafts, color: 'text-warning' },
    { view: 'disabled', icon: EyeOff, label: 'Disabled', value: s?.disabled, color: 'text-muted' },
    { view: 'archived', icon: Archive, label: 'Archived', value: s?.archived, color: 'text-muted' },
  ] as const;

  return (
    <section aria-label={title ?? 'Knowledge Hub statistics'} className="space-y-3">
      {title && (
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <Link href="/admin/knowledge" className="text-xs font-medium text-accent-2 hover:underline">
            Open Knowledge Hub
          </Link>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
        {cards.map(({ view, icon: Icon, label, value, color }) => (
          <Link
            key={view}
            href={viewHref(view)}
            aria-label={`${label}: ${value ?? 'loading'}`}
            aria-current={active === view ? 'true' : undefined}
            className={cn('flex items-center gap-3 rounded-xl border bg-surface px-3.5 py-2.5 transition-colors hover:border-border-strong hover:bg-surface-hover/50 max-sm:first:col-span-2', active === view ? 'border-accent/50!' : 'border-border')}
          >
            <Icon aria-hidden className={cn('h-4 w-4 shrink-0', color)} />
            <span className="flex-1 text-[13px] font-medium text-muted">{label}</span>
            {value === undefined ? <Skeleton className="h-5 w-6 rounded" /> : <span className="text-lg font-semibold tabular-nums text-foreground">{value}</span>}
          </Link>
        ))}
      </div>
    </section>
  );
}
