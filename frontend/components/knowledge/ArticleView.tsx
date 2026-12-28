import Link from 'next/link';
import { BookOpenText, CalendarDays, ChevronRight, Clock3, ExternalLink, Lightbulb, MapPin, Milestone, Tag, Users } from 'lucide-react';
import type { PublicKnowledgeArticle, PublicKnowledgeCard } from '@/lib/api/knowledge';
import { eventWhen, timelineOf } from '@/lib/knowledge/dates';
import { isHindi } from '@/lib/knowledge/editor';
import { safeHref } from '@/lib/knowledge/inline';
import { cn } from '@/utils/cn';
import { ArticleBody, KnowledgeTimeline } from './ArticleBody';
import { BilingualBody } from './BilingualBody';
import { CoverImage, KnowledgeCard } from './KnowledgeCard';

type Article = PublicKnowledgeArticle['article'];

/**
 * One Knowledge Hub article as a reading page: category, title, date, cover, description, key
 * figures, location, timeline and reference — then related articles (the short cards sit beside the text on wide screens). The public page
 * and the admin preview both render this, so what an administrator previews is what visitors get.
 */
export function ArticleView({ article: a, related = [], hrefBase = '/knowledge', preview }: { article: Article; related?: PublicKnowledgeCard[]; hrefBase?: string; preview?: boolean }) {
  const when = eventWhen(a);
  const source = a.sourceUrl ? safeHref(a.sourceUrl) : null;
  const credit = a.imageCredit;
  const timeline = timelineOf(a);
  const hasAside = Boolean(a.importantFacts.length || a.people.length || a.location || a.tags.length || a.source || source);
  return (
    <article className="relative">
      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1 text-sm text-muted">
        {preview ? (
          <span>Knowledge Hub</span>
        ) : (
          <Link href={hrefBase} className="hover:text-foreground">
            Knowledge Hub
          </Link>
        )}
        {a.category && (
          <>
            <ChevronRight aria-hidden className="h-3.5 w-3.5" />
            {preview ? (
              <span>{a.category.name}</span>
            ) : (
              <Link href={`${hrefBase}?category=${encodeURIComponent(a.category.slug)}`} className="hover:text-foreground">
                {a.category.name}
              </Link>
            )}
          </>
        )}
      </nav>

      <header className="max-w-3xl">
        <div className="flex flex-wrap items-center gap-2">
          {a.category && <span className="mk-badge rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide text-accent-2">{a.category.name}</span>}
          {a.subCategory && <span className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted">{a.subCategory}</span>}
        </div>
        <h1 className="brand-title mt-4 text-balance text-[32px] leading-[1.1] [overflow-wrap:anywhere] text-foreground sm:text-[46px]">{a.title}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
          {when && (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays aria-hidden className="h-4 w-4 text-accent-2" />
              {when}
            </span>
          )}
          {a.location && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin aria-hidden className="h-4 w-4 text-accent-2" />
              {a.location}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <Clock3 aria-hidden className="h-4 w-4 text-accent-2" />
            {a.readingMinutes} min read
          </span>
        </div>
        {a.shortDescription && <p className="mt-5 text-pretty text-lg leading-relaxed text-foreground-soft sm:text-xl">{a.shortDescription}</p>}
      </header>

      {/* No cover → no empty placeholder: the text starts right after the header. */}
      {a.coverImage && (
      <figure className="mt-8 overflow-hidden rounded-3xl border border-border bg-surface">
        {/* The whole picture, never larger than it is (stretching blurs it) nor taller than the screen shows.
            The space beside it is filled with the same picture, blurred (scaled up so its soft edges stay outside). */}
        <div className="relative isolate flex justify-center overflow-hidden bg-surface-hover">
          <CoverImage src={a.coverImage} alt="" eager className="absolute inset-0 -z-10 h-full w-full scale-125 blur-2xl" />
          <CoverImage src={a.coverImage} alt={a.imageAlt} eager className="h-auto max-h-[min(70vh,520px)] w-auto max-w-full" />
        </div>
        {credit && (credit.author || credit.license) && (
          <figcaption className="px-4 py-2.5 text-xs text-subtle">
            Image: {credit.author || 'Unknown author'}
            {credit.license && (
              <>
                {' · '}
                {credit.licenseUrl ? (
                  <a href={credit.licenseUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2 hover:text-foreground">
                    {credit.license}
                  </a>
                ) : (
                  credit.license
                )}
              </>
            )}
            {credit.sourceUrl && (
              <>
                {' · '}
                <a href={credit.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2 hover:text-foreground">
                  {credit.provider || 'Source'}
                </a>
              </>
            )}
          </figcaption>
        )}
      </figure>
      )}

      {/* On a phone both columns dissolve into one, in reading order (the order-* classes). */}
      <div className={cn('mt-10 flex flex-col gap-8 lg:gap-10', hasAside ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_320px]' : 'max-w-3xl')}>
        <div className="max-lg:contents min-w-0 lg:space-y-12">
          {a.content.length > 0 && (
            <div className="min-w-0">
              {isHindi(a.content) ? <ArticleBody blocks={a.content} /> : <BilingualBody english={a.content} hindi={a.contentHi ?? []} slug={preview ? undefined : a.slug} />}
            </div>
          )}

          {timeline.length > 0 && (
            <section className="max-lg:order-3" aria-labelledby="timeline-heading">
              <SectionTitle id="timeline-heading" icon={Milestone}>
                Timeline
              </SectionTitle>
              <div className="mt-6">
                <KnowledgeTimeline entries={timeline} />
              </div>
            </section>
          )}
        </div>

        {hasAside && (
        <aside className="max-lg:contents lg:sticky lg:top-24 lg:space-y-5 lg:self-start">
          {a.importantFacts.length > 0 && (
            <div className="mk-card rounded-2xl p-5 max-lg:order-1">
              <SectionTitle icon={Lightbulb} small>
                Important facts
              </SectionTitle>
              <ul className="mt-4 space-y-3">
                {a.importantFacts.map((f, i) => (
                  <li key={i} className="flex gap-3 text-sm leading-relaxed text-foreground-soft">
                    <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[11px] font-bold text-accent-2">
                      {i + 1}
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {a.people.length > 0 && (
            <div className="mk-card rounded-2xl p-5 max-lg:order-1">
              <SectionTitle icon={Users} small>
                Key Figures
              </SectionTitle>
              <ul className="mt-4 flex flex-wrap gap-2">
                {a.people.map((p) => (
                  <li key={p} className="rounded-full border border-border bg-surface-hover/50 px-3 py-1 text-sm text-foreground-soft">
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {a.location && (
            <div className="mk-card rounded-2xl p-5 max-lg:order-2">
              <SectionTitle icon={MapPin} small>
                Location
              </SectionTitle>
              <p className="mt-3 text-sm text-foreground-soft">{a.location}</p>
            </div>
          )}

          {a.tags.length > 0 && (
            <div className="mk-card rounded-2xl p-5 max-lg:order-5">
              <SectionTitle icon={Tag} small>
                Tags
              </SectionTitle>
              <ul className="mt-4 flex flex-wrap gap-2">
                {a.tags.map((t) =>
                  preview ? (
                    <li key={t} className="rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent-2">
                      #{t}
                    </li>
                  ) : (
                    <li key={t}>
                      <Link href={`${hrefBase}?q=${encodeURIComponent(t)}`} className="inline-block rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent-2 hover:bg-accent/20">
                        #{t}
                      </Link>
                    </li>
                  ),
                )}
              </ul>
            </div>
          )}

          {(a.source || source) && (
            <div className="mk-card rounded-2xl p-5 max-lg:order-4">
              <SectionTitle icon={BookOpenText} small>
                Reference
              </SectionTitle>
              <p className="mt-3 text-sm text-foreground-soft">
                {source ? (
                  <a href={source} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 font-medium text-accent-2 hover:underline">
                    {a.source || sourceLabel(source)}
                    <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  a.source
                )}
              </p>
            </div>
          )}
        </aside>
        )}
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="mt-16 border-t border-border pt-10">
          <SectionTitle id="related-heading" icon={BookOpenText}>
            Related Knowledge
          </SectionTitle>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((r) => (
              <KnowledgeCard key={r.slug} article={r} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

function SectionTitle({ children, icon: Icon, id, small }: { children: string; icon: typeof Tag; id?: string; small?: boolean }) {
  return (
    <h2 id={id} className={small ? 'flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-foreground' : 'flex items-center gap-2.5 text-xl font-bold tracking-tight text-foreground sm:text-2xl'}>
      <Icon aria-hidden className={small ? 'h-4 w-4 text-accent-2' : 'h-5 w-5 text-accent-2'} />
      {children}
    </h2>
  );
}

/** A source link's site name, or the path itself for a same-site link (never throws). */
function sourceLabel(href: string): string {
  try {
    return new URL(href).hostname;
  } catch {
    return href;
  }
}
