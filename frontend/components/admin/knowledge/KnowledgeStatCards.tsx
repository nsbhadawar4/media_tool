'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Archive, EyeOff, FileClock, Landmark, Send, Star } from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi } from '@/lib/api/knowledge';
import { StatCard, StatCardSkeleton } from '@/components/admin/StatCard';

/**
 * Knowledge Hub figures (total, published, drafts, disabled, archived, featured), live from the
 * database. Each card opens the list on its tab — on the Knowledge Hub page and the admin dashboard.
 */
export function KnowledgeStatCards({ title }: { title?: string }) {
  const stats = useQuery({ queryKey: [...KNOWLEDGE_KEY, 'stats'], queryFn: async ({ signal }) => (await knowledgeApi.stats(signal)).data });
  const s = stats.data;
  const cards = s
    ? [
        { href: '/admin/knowledge', icon: Landmark, label: 'Total articles', value: s.total, hint: 'Not archived', accent: 'accent' as const },
        { href: '/admin/knowledge/published', icon: Send, label: 'Published', value: s.published, hint: 'Live when enabled', accent: 'success' as const },
        { href: '/admin/knowledge/drafts', icon: FileClock, label: 'Drafts', value: s.drafts, hint: 'Not shown to visitors', accent: 'warning' as const },
        { href: '/admin/knowledge/disabled', icon: EyeOff, label: 'Disabled', value: s.disabled, hint: 'Switched off', color: '#A8B1B8' },
        { href: '/admin/knowledge/archived', icon: Archive, label: 'Archived', value: s.archived, hint: 'Restorable', color: '#8E9AAF' },
        { href: '/admin/knowledge/featured', icon: Star, label: 'Featured', value: s.featured, hint: `Highlighted on /history`, color: '#F59E0B' },
      ]
    : [];

  if (stats.isError) return null;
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-6">
        {!s
          ? Array.from({ length: 6 }, (_, i) => <StatCardSkeleton key={i} />)
          : cards.map((c, i) => (
              <Link key={c.label} href={c.href} aria-label={`${c.label}: ${c.value} — open`} className="rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
                <StatCard index={i} icon={c.icon} label={c.label} value={String(c.value)} hint={c.hint} accent={'accent' in c ? c.accent : undefined} color={'color' in c ? c.color : undefined} />
              </Link>
            ))}
      </div>
    </section>
  );
}
