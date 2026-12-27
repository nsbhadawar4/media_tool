import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Landmark, SearchX, Sparkles } from 'lucide-react';
import { getPublicKnowledge } from '@/lib/server/contentCatalog';
import { ContentUnavailableError } from '@/lib/server/contentErrors';
import { HubSearch } from '@/components/knowledge/HubSearch';
import { KnowledgeCard } from '@/components/knowledge/KnowledgeCard';
import { siteMetadataBase } from '@/lib/site';
import { cn } from '@/utils/cn';

/**
 * /knowledge — the Knowledge Hub: history, general knowledge, science, music and more, all written in
 * Admin → Knowledge Hub. Only published, enabled articles in enabled categories are ever read here
 * (the backend's publicFilter). Search, category and sort live in the address, so every view is a link.
 */
export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

function searchOf(sp: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams();
  for (const key of ['q', 'category', 'sort', 'page']) {
    const v = one(sp[key]).slice(0, 120);
    if (v) params.set(key, v);
  }
  return params.toString();
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const category = one(sp.category);
  const read = await getPublicKnowledge(searchOf(sp));
  const page = read.status === 'ok' ? read.data : null;
  return {
    title: 'Knowledge Hub — History, events and stories — media_tool',
    description: page?.activeCategory?.description || page?.page?.intro,
    alternates: { canonical: category ? `/knowledge?category=${encodeURIComponent(category)}` : '/knowledge' },
    metadataBase: await siteMetadataBase(),
  };
}

export default async function HistoryPage({ searchParams }: Props) {
  const sp = await searchParams;
  const search = searchOf(sp);
  const read = await getPublicKnowledge(search);
  if (read.status === 'error') throw new ContentUnavailableError('knowledge');
  const q = one(sp.q);
  const sort = one(sp.sort) || 'latest';
  const category = one(sp.category);
  const data = read.status === 'ok' ? read.data : null;
  const filtered = Boolean(q || category);
  const showFeatured = data && !filtered && data.meta.page === 1 && data.featured.length > 0;

  // Opens the list with one wide story — unless Featured already does, or it is a list of matches.
  const lead = data && !showFeatured && !q && data.meta.page === 1 ? data.articles[0] : undefined;
  const rest = data ? (lead ? data.articles.slice(1) : data.articles) : [];

  const link = (patch: Record<string, string | number | null>) => {
    const params = new URLSearchParams(search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || (k === 'page' && v === 1)) params.delete(k);
      else params.set(k, String(v));
    }
    if (!('page' in patch)) params.delete('page');
    const qs = params.toString();
    return `/knowledge${qs ? `?${qs}` : ''}`;
  };

  return (
    <div className="kh">
      <section className="kh-hero relative overflow-hidden px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-14 lg:px-8">
        <div className="relative mx-auto max-w-6xl">
          <p className="mk-eyebrow inline-flex items-center gap-3 text-[13px] font-semibold uppercase tracking-[0.22em] text-accent-2 sm:text-sm">
            <span aria-hidden className="h-0.5 w-10 shrink-0 rounded-full bg-current" />
            Knowledge Hub
          </p>
          <h1 className="brand-title mt-4 text-balance text-[34px] leading-[1.08] [overflow-wrap:anywhere] text-foreground sm:text-[52px]">
            {data?.activeCategory ? data.activeCategory.name : (data?.page?.heading ?? 'Knowledge Hub')}
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-[15px] leading-relaxed text-muted sm:text-[17px]">
            {data?.activeCategory?.description || data?.page?.intro}
          </p>
          <div className="mt-8 max-w-2xl">
            <HubSearch q={q} sort={sort} category={category} />
          </div>
        </div>
      </section>

      {data && data.categories.length > 0 && (
        <div className="border-b border-border bg-surface px-4 sm:px-6 lg:px-8">
          <nav aria-label="Categories" className="app-no-scrollbar -mx-4 flex max-w-6xl gap-2 overflow-x-auto px-4 py-4 sm:mx-auto sm:flex-wrap sm:px-0">
            <CategoryChip href={link({ category: null })} active={!category} label="All" />
            {data.categories.map((c) => (
              <CategoryChip key={c.slug} href={link({ category: c.slug })} active={category === c.slug} label={c.name} count={c.count} />
            ))}
          </nav>
        </div>
      )}

      <div className="px-4 pb-24 pt-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        {showFeatured && (
          <section aria-labelledby="featured-heading" className="mb-14">
            <h2 id="featured-heading" className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              <Sparkles aria-hidden className="h-5 w-5 text-accent-2" />
              Featured
            </h2>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {data.featured.slice(0, 2).map((a) => (
                <KnowledgeCard key={a.slug} article={a} large />
              ))}
            </div>
            {data.featured.length > 2 && (
              <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {data.featured.slice(2).map((a) => (
                  <KnowledgeCard key={a.slug} article={a} />
                ))}
              </div>
            )}
          </section>
        )}

        <section aria-labelledby="articles-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="articles-heading" className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {q ? `Results for “${q}”` : data?.activeCategory ? `All in ${data.activeCategory.name}` : 'All articles'}
            </h2>
            {data && (
              <p className="rounded-full border border-border bg-surface px-3 py-1 text-sm font-medium text-muted">
                {data.meta.total} article{data.meta.total === 1 ? '' : 's'}
              </p>
            )}
          </div>

          {data && data.articles.length === 0 && data.meta.total > 0 ? (
            <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-border-strong bg-surface/40 px-6 py-16 text-center">
              <h3 className="text-lg font-semibold text-foreground">There is no page {data.meta.page}</h3>
              <p className="mt-1.5 max-w-sm text-sm text-muted">
                These articles fit on {data.meta.totalPages} page{data.meta.totalPages === 1 ? '' : 's'}.
              </p>
              <Link href={link({ page: 1 })} className="mk-btn-ghost mt-6 inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold text-foreground">
                Go to the first page
              </Link>
            </div>
          ) : !data || data.articles.length === 0 ? (
            <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-border-strong bg-surface/40 px-6 py-16 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface text-accent-2">
                {filtered ? <SearchX aria-hidden className="h-6 w-6" /> : <Landmark aria-hidden className="h-6 w-6" />}
              </span>
              <h3 className="mt-5 text-lg font-semibold text-foreground">{filtered ? 'Nothing matches that search' : 'Articles are on their way'}</h3>
              <p className="mt-1.5 max-w-sm text-sm text-muted">{filtered ? 'Try another word, or browse all categories.' : 'New stories are being written. Check back soon.'}</p>
              {filtered && (
                <Link href="/knowledge" className="mk-btn-ghost mt-6 inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold text-foreground">
                  Clear filters
                </Link>
              )}
            </div>
          ) : (
            <>
              {lead && (
                <div className="mt-6">
                  <KnowledgeCard article={lead} wide />
                </div>
              )}
              {rest.length > 0 && (
                <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {rest.map((a) => (
                    <KnowledgeCard key={a.slug} article={a} />
                  ))}
                </div>
              )}
              {data.meta.totalPages > 1 && (
                <nav aria-label="Pages" className="mt-10 flex items-center justify-between border-t border-border pt-6">
                  <p className="text-sm text-muted">
                    Page {data.meta.page} of {data.meta.totalPages}
                  </p>
                  <div className="flex gap-2">
                    <PageLink href={data.meta.page > 1 ? link({ page: data.meta.page - 1 }) : null} label="Previous page">
                      <ChevronLeft className="h-4 w-4" />
                      <span className="hidden sm:inline">Previous</span>
                    </PageLink>
                    <PageLink href={data.meta.page < data.meta.totalPages ? link({ page: data.meta.page + 1 }) : null} label="Next page">
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight className="h-4 w-4" />
                    </PageLink>
                  </div>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
      </div>
    </div>
  );
}

function CategoryChip({ href, active, label, count }: { href: string; active: boolean; label: string; count?: number }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors',
        active ? 'kh-chip-on' : 'border-border bg-surface text-muted hover:bg-surface-hover hover:text-foreground',
      )}
    >
      {label}
      {count !== undefined && <span className={cn('text-xs font-semibold tabular-nums', !active && 'text-subtle')}>{count}</span>}
    </Link>
  );
}

function PageLink({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  const cls = 'inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 text-sm font-medium transition';
  return href ? (
    <Link href={href} aria-label={label} className={cn(cls, 'text-foreground hover:border-border-strong hover:bg-surface-hover')}>
      {children}
    </Link>
  ) : (
    <span aria-disabled className={cn(cls, 'cursor-not-allowed text-muted opacity-50')}>
      {children}
    </span>
  );
}
