import type { ReactNode } from 'react';
import { CalendarDays } from 'lucide-react';
import type { KnowledgeBlock, KnowledgeTimelineEntry } from '@/lib/api/knowledge';
import { resolveAssetUrl } from '@/lib/api/client';
import { parseInline, type InlineToken } from '@/lib/knowledge/inline';
import { cn } from '@/utils/cn';

/**
 * A Knowledge Hub article's body, rendered from its blocks by our own elements — never from HTML —
 * so whatever an article holds can't inject markup. Used by the public page and the admin preview.
 */

function renderTokens(tokens: InlineToken[], key = 'i'): ReactNode[] {
  return tokens.map((t, i) => {
    const k = `${key}-${i}`;
    if (t.kind === 'text') return <span key={k}>{t.text}</span>;
    if (t.kind === 'bold') return <strong key={k} className="font-semibold text-foreground">{renderTokens(t.children, k)}</strong>;
    if (t.kind === 'italic') return <em key={k}>{renderTokens(t.children, k)}</em>;
    const external = /^https?:/.test(t.href);
    return (
      <a key={k} href={t.href} className="font-medium text-accent-2 underline decoration-accent-2/40 underline-offset-2 hover:decoration-accent-2" {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}>
        {renderTokens(t.children, k)}
      </a>
    );
  });
}

/** Text with **bold**, *italic* and [links](https://…), as elements. */
export function InlineText({ text }: { text: string }) {
  return <>{renderTokens(parseInline(text))}</>;
}

/** A picture's address as the browser loads it (our uploads live on the API's origin in development). */
export const imageSrc = (url: string) => (url ? resolveAssetUrl(url) : '');

export function ArticleBody({ blocks }: { blocks: KnowledgeBlock[] }) {
  return (
    <div className="space-y-5 text-[16px] leading-[1.8] text-foreground-soft sm:text-[17px]">
      {blocks.map((b, i) => (
        <Block key={i} block={b} />
      ))}
    </div>
  );
}

function Block({ block: b }: { block: KnowledgeBlock }) {
  switch (b.type) {
    case 'heading':
      return b.level === 3 ? (
        <h3 className="pt-2 text-lg font-semibold tracking-tight text-foreground sm:text-xl">{b.text}</h3>
      ) : (
        <h2 className="pt-4 text-xl font-bold tracking-tight text-foreground sm:text-2xl">{b.text}</h2>
      );
    case 'paragraph':
      return b.text ? (
        <p className="whitespace-pre-line text-pretty">
          <InlineText text={b.text} />
        </p>
      ) : null;
    case 'quote':
      return b.text ? (
        <blockquote className="rounded-r-2xl border-l-4 border-accent-2/70 bg-accent/5 px-5 py-4 italic text-foreground">
          <p className="whitespace-pre-line">
            <InlineText text={b.text} />
          </p>
          {b.cite && <footer className="mt-2 text-sm not-italic text-muted">— {b.cite}</footer>}
        </blockquote>
      ) : null;
    case 'list': {
      if (!b.items.length) return null;
      const Tag = b.ordered ? 'ol' : 'ul';
      return (
        <Tag className={cn('space-y-2 pl-6', b.ordered ? 'list-decimal' : 'list-disc', 'marker:text-accent-2')}>
          {b.items.map((item, i) => (
            <li key={i} className="pl-1">
              <InlineText text={item} />
            </li>
          ))}
        </Tag>
      );
    }
    case 'image':
      return b.url ? (
        <figure className="overflow-hidden rounded-2xl border border-border bg-surface-hover">
          {/* eslint-disable-next-line @next/next/no-img-element -- uploads and licensed links of any size; lazy-loaded */}
          <img src={imageSrc(b.url)} alt={b.alt || b.caption || ''} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="mx-auto h-auto max-h-[min(70vh,520px)] w-auto max-w-full object-contain" />
          {(b.caption || b.cite) && (
            <figcaption className="px-4 py-3 text-sm text-muted">
              {b.caption}
              {b.cite && <span className="mt-0.5 block text-xs text-subtle">{b.cite}</span>}
            </figcaption>
          )}
        </figure>
      ) : null;
    case 'table': {
      if (!b.rows.length) return null;
      const [head, ...rest] = b.rows;
      return (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="bg-surface-hover/60 text-foreground">
              <tr>
                {head.map((c, i) => (
                  <th key={i} scope="col" className="px-4 py-3 font-semibold">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {rest.map((row, r) => (
                <tr key={r}>
                  {row.map((c, i) => (
                    <td key={i} className="px-4 py-3 align-top">
                      <InlineText text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    default:
      return null;
  }
}

/** The article's timeline: a vertical line of dated steps (stacked on a phone, the same shape everywhere). */
export function KnowledgeTimeline({ entries }: { entries: KnowledgeTimelineEntry[] }) {
  if (!entries.length) return null;
  return (
    <ol className="relative space-y-6 border-l-2 border-accent-2/30 pl-6 sm:pl-8">
      {entries.map((e, i) => (
        <li key={i} className="relative">
          <span aria-hidden className="absolute -left-[33px] top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-accent-2 bg-background sm:-left-[41px]">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-2" />
          </span>
          {e.date && (
            <p className="inline-flex items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent-2">
              <CalendarDays aria-hidden className="h-3.5 w-3.5" />
              {e.date}
            </p>
          )}
          {e.title && <p className="mt-2 font-semibold text-foreground">{e.title}</p>}
          {e.description && <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-muted">{e.description}</p>}
        </li>
      ))}
    </ol>
  );
}
