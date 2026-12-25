'use client';

import { useParams } from 'next/navigation';
import { ArticleEditor } from '@/components/admin/knowledge/ArticleEditor';

/** /admin/knowledge/[id]/edit — edit an article; publish, unpublish or restore it. */
export default function AdminEditArticlePage() {
  const { id } = useParams<{ id: string }>();
  return <ArticleEditor id={/^[a-f0-9]{24}$/.test(id) ? id : '000000000000000000000000'} />;
}
