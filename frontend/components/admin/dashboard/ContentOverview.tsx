'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { adminContentApi } from '@/lib/api/adminContent';
import { InlineErrorState } from '@/components/ui/ErrorState';
import { CONTENT_TYPES, COURSES_INFO, NAV_ORDER } from '@/components/admin/content/contentTypes';

/**
 * The admin dashboard's "Website content": every kind of managed content with its live counts
 * from the database. Each card opens the screen that manages it. The counts share their cache
 * entry with those screens, so a change made there shows here.
 */
export function ContentOverview() {
  const stats = useQuery({ queryKey: ['admin', 'content', 'stats'], queryFn: async () => (await adminContentApi.stats()).data });
  const data = stats.data;

  const cards = [
    ...CONTENT_TYPES.map((t) => ({
      slug: t.slug,
      href: t.href,
      label: t.label,
      description: t.description,
      icon: t.icon,
      // Dashboard blocks and header links are simply on or off.
      figures: data && (t.type === 'dashboard_widget' || t.type === 'nav_item') ? [
        { label: 'On', value: data[t.type].total - data[t.type].disabled, tone: 'text-success' },
        { label: 'Off', value: data[t.type].disabled, tone: 'text-subtle' },
      ] : data ? [
        { label: 'Active', value: data[t.type].active, tone: 'text-success' },
        { label: 'Disabled', value: data[t.type].disabled, tone: 'text-danger' },
        { label: 'Hidden', value: data[t.type].hidden, tone: 'text-warning' },
        { label: 'Archived', value: data[t.type].archived, tone: 'text-subtle' },
      ] : null,
      total: data?.[t.type].total,
    })),
    {
      slug: COURSES_INFO.slug,
      href: `/admin/content/${COURSES_INFO.slug}`,
      label: COURSES_INFO.label,
      description: COURSES_INFO.description,
      icon: COURSES_INFO.icon,
      figures: data ? [
        { label: 'Published', value: data.course.active, tone: 'text-success' },
        { label: 'Unpublished', value: data.course.total - data.course.active, tone: 'text-warning' },
        { label: 'Archived', value: data.course.archived, tone: 'text-subtle' },
      ] : null,
      total: data?.course.total,
    },
  ].sort((a, b) => NAV_ORDER.indexOf(a.slug) - NAV_ORDER.indexOf(b.slug));

  return (
    <section id="website-content" aria-labelledby="website-content-heading" className="flex scroll-mt-4 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="website-content-heading" className="brand-title text-base font-semibold tracking-tight text-foreground">Website content</h2>
          <p className="text-xs text-muted">What visitors and users see, and what&apos;s switched on</p>
        </div>
        <Link href="/admin/pages" className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-medium text-accent transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
          Manage Pages
        </Link>
      </div>

      {stats.isError ? (
        <div className="rounded-2xl border border-border bg-surface">
          <InlineErrorState error={stats.error} onRetry={() => stats.refetch()} subject="content figures" />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          {cards.map((card, i) => {
            const Icon = card.icon;
            return (
              <li key={card.slug} className="anim-rise-scale min-w-0" style={{ '--i': i } as React.CSSProperties}>
                <Link
                  href={card.href}
                  className="card-interactive group flex h-full flex-col rounded-2xl border border-border bg-surface p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                      <Icon className="h-[18px] w-[18px]" aria-hidden />
                    </span>
                    <span className="text-[23px] font-semibold leading-none tabular-nums tracking-tight text-foreground sm:text-[28px]">
                      {card.total ?? <span className="inline-block h-7 w-10 animate-pulse rounded bg-surface-hover align-middle" />}
                    </span>
                  </div>
                  <h3 className="mt-3 flex items-center gap-1 text-sm font-semibold text-foreground">
                    {card.label}
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-subtle transition group-hover:text-foreground" aria-hidden />
                  </h3>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted">{card.description}</p>
                  <dl className="mt-auto grid grid-cols-2 gap-x-4 gap-y-1 pt-3">
                    {card.figures
                      ? card.figures.map((f) => (
                          <div key={f.label} className="flex min-w-0 items-baseline justify-between gap-2">
                            <dt className="truncate text-xs text-subtle">{f.label}</dt>
                            <dd className={`text-sm font-semibold tabular-nums ${f.tone}`}>{f.value}</dd>
                          </div>
                        ))
                      : Array.from({ length: 4 }, (_, j) => <div key={j} className="h-5 animate-pulse rounded bg-surface-hover" />)}
                  </dl>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
