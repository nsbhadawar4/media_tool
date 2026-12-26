'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Info, PencilLine } from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi } from '@/lib/api/knowledge';
import { draftFrom, previewOf } from '@/lib/knowledge/editor';
import { ArticleView } from '@/components/knowledge/ArticleView';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from './StatusBadge';

/** The saved article rendered exactly as the public page renders it — drafts, disabled and archived ones too. */
export function ArticlePreview({ id }: { id: string }) {
  const article = useQuery({ queryKey: [...KNOWLEDGE_KEY, 'article', id], queryFn: async ({ signal }) => (await knowledgeApi.get(id, signal)).data });
  if (article.isError) return <ErrorState error={article.error} onRetry={() => void article.refetch()} subject="this article" />;
  if (!article.data) return <Skeleton className="h-[70vh] w-full rounded-2xl" />;
  const a = article.data;
  const visible = a.status === 'published' && a.isEnabled && a.category?.isEnabled;
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/admin/knowledge" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Knowledge Articles
        </Link>
        <Link href={`/admin/knowledge/${a.id}/edit`} className="btn-primary inline-flex h-10 items-center gap-2 self-start rounded-xl px-4 text-sm font-semibold text-accent-foreground">
          <PencilLine className="h-4 w-4" /> Edit article
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground-soft">
        <Info className="h-4 w-4 text-accent-2" />
        Preview
        <StatusBadge status={a.status} isEnabled={a.isEnabled} />
        <span className="text-muted">{visible ? `· Live at /knowledge/${a.slug}` : '· Not visible to visitors'}</span>
      </div>
      <div className="rounded-3xl border border-border bg-background p-4 sm:p-8">
        <ArticleView article={previewOf(draftFrom(a), a.category ? { name: a.category.name, slug: a.category.slug } : null)} preview />
      </div>
    </div>
  );
}
