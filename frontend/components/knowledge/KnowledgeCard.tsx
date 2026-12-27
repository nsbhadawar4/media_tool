import Link from 'next/link';
import { ArrowRight, CalendarDays, Clock3, Landmark, MapPin } from 'lucide-react';
import type { PublicKnowledgeCard } from '@/lib/api/knowledge';
import { eventWhen } from '@/lib/knowledge/dates';
import { imageSrc } from './ArticleBody';
import { cn } from '@/utils/cn';

export const articlePath = (slug: string) => `/knowledge/${encodeURIComponent(slug)}`;

/** A cover picture, or a calm placeholder when the article has none. */
export function CoverImage({ src, alt, className, eager }: { src: string; alt: string; className?: string; eager?: boolean }) {
  if (!src) {
    return (
      <div aria-hidden className={cn('flex items-center justify-center bg-linear-to-br from-accent/20 via-surface to-accent-2/10 text-accent-2/60', className)}>
        <Landmark className="h-10 w-10" strokeWidth={1.5} />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- our uploads (already optimised WebP) or licensed links
    <img src={imageSrc(src)} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" className={cn('object-cover', className)} />
  );
}

/**
 * An article on the hub page: cover, category, date, title, summary and Read more. `wide` puts the cover
 * beside the text on larger screens.
 */
export function KnowledgeCard({ article: a, large: tall, wide }: { article: PublicKnowledgeCard; large?: boolean; wide?: boolean }) {
  const large = tall || wide;
  const when = eventWhen(a);
  return (
    <article className={cn('mk-card card-lift group relative flex h-full flex-col overflow-hidden rounded-2xl', wide && 'md:grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]')}>
      <div className={cn('relative overflow-hidden', large ? 'aspect-[16/9]' : 'aspect-[16/10]', wide && 'md:aspect-auto md:min-h-[340px]')}>
        <CoverImage src={a.coverImage} alt={a.imageAlt} className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
        {a.category && (
          <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-white backdrop-blur">
            {a.category.name}
          </span>
        )}
      </div>
      <div className={cn('flex flex-1 flex-col p-5', large && 'sm:p-7', wide && 'md:justify-center lg:p-10')}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {when && (
            <span className="inline-flex items-center gap-1">
              <CalendarDays aria-hidden className="h-3.5 w-3.5" />
              {when}
            </span>
          )}
          {a.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin aria-hidden className="h-3.5 w-3.5" />
              {a.location}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Clock3 aria-hidden className="h-3.5 w-3.5" />
            {a.readingMinutes} min read
          </span>
        </div>
        <h3 className={cn('mt-2.5 text-balance font-bold leading-snug tracking-tight text-foreground', wide ? 'text-2xl sm:text-3xl' : large ? 'text-xl sm:text-2xl' : 'text-lg')}>
          <Link href={articlePath(a.slug)} className="after:absolute after:inset-0 focus-visible:outline-none">
            {a.title}
          </Link>
        </h3>
        {a.shortDescription && <p className={cn('mt-2 text-pretty text-sm leading-relaxed text-muted', large ? 'line-clamp-3' : 'line-clamp-2')}>{a.shortDescription}</p>}
        <span className={cn('inline-flex items-center gap-1.5 pt-5 text-sm font-semibold text-accent-2', !wide && 'mt-auto')}>
          Read more
          <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </article>
  );
}
