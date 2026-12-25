import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPublicArticle } from '@/lib/server/contentCatalog';
import { ContentUnavailableError } from '@/lib/server/contentErrors';
import { ArticleView } from '@/components/knowledge/ArticleView';
import { articlePath } from '@/components/knowledge/KnowledgeCard';
import { resolveAssetUrl } from '@/lib/api/client';
import { siteMetadataBase } from '@/lib/site';

/**
 * /history/<slug> — one Knowledge Hub article as a reading page. A draft, archived or disabled article,
 * or one in a disabled category, is a 404 here (the backend refuses it), even to someone with the link.
 */
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const read = await getPublicArticle(slug);
  const a = read.status === 'ok' ? read.data.article : null;
  const image = a?.coverImage && !a.coverImage.startsWith('/api/') ? a.coverImage : undefined;
  return {
    title: a ? `${a.title} — Knowledge Hub — media_tool` : 'Article — Knowledge Hub — media_tool',
    description: a?.shortDescription || 'History, events and the stories behind them.',
    alternates: { canonical: articlePath(slug) },
    metadataBase: await siteMetadataBase(),
    ...(a ? { openGraph: { type: 'article', title: a.title, description: a.shortDescription, ...(image ? { images: [resolveAssetUrl(image)] } : {}) } } : {}),
  };
}

export default async function ArticlePage({ params }: Params) {
  const { slug } = await params;
  const read = await getPublicArticle(slug);
  if (read.status === 'error') throw new ContentUnavailableError('knowledge');
  if (read.status === 'missing') notFound();
  return (
    <div className="relative px-4 pb-24 pt-8 sm:px-6 sm:pt-12 lg:px-8">
      <div aria-hidden className="mk-hero-glow mk-hero-fade pointer-events-none absolute inset-x-0 top-0 h-[520px]" />
      <div className="relative mx-auto max-w-6xl">
        <ArticleView article={read.data.article} related={read.data.related} />
      </div>
    </div>
  );
}
