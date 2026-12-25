import Link from 'next/link';
import { ArrowRight, CalendarDays, Clock3, Landmark, MapPin } from 'lucide-react';
import type { PublicKnowledgeCard } from '@/lib/api/knowledge';
import { imageSrc } from './ArticleBody';
import { cn } from '@/utils/cn';

/** When it happened, as the article states it ("1939 – 1945"), or the date itself. */
export function eventWhen(a: Pick<PublicKnowledgeCard, 'eventDate' | 'eventDateLabel'>): string {
  if (a.eventDateLabel) return a.eventDateLabel;
  if (!a.eventDate) return '';
  return new Date(a.eventDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export const articlePath = (slug: string) => `/history/${encodeURIComponent(slug)}`;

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

/** An article on the hub page: cover, category, date, title, summary and Read more. */
export function KnowledgeCard({ article: a, large }: { article: PublicKnowledgeCard; large?: boolean }) {
  const when = eventWhen(a);
  return (
    <article className="mk-card card-lift group relative flex h-full flex-col overflow-hidden rounded-2xl">
      <div className={cn('relative overflow-hidden', large ? 'aspect-[16/9]' : 'aspect-[16/10]')}>
        <CoverImage src={a.coverImage} alt={a.imageAlt} className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
        {a.category && (
          <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-white backdrop-blur">
            {a.category.name}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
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
        <h3 className={cn('mt-2.5 text-balance font-bold leading-snug tracking-tight text-foreground', large ? 'text-xl sm:text-2xl' : 'text-lg')}>
          <Link href={articlePath(a.slug)} className="after:absolute after:inset-0 focus-visible:outline-none">
            {a.title}
          </Link>
        </h3>
        {a.shortDescription && <p className={cn('mt-2 text-pretty text-sm leading-relaxed text-muted', large ? 'line-clamp-3' : 'line-clamp-2')}>{a.shortDescription}</p>}
        <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-accent-2">
          Read more
          <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </article>
  );
}
