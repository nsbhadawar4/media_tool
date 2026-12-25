'use client';

import { useParams } from 'next/navigation';
import { ArticlePreview } from '@/components/admin/knowledge/ArticlePreview';

/** /admin/knowledge/[id]/preview — the saved article as visitors will read it, whatever its status. */
export default function AdminArticlePreviewPage() {
  const { id } = useParams<{ id: string }>();
  return <ArticlePreview id={/^[a-f0-9]{24}$/.test(id) ? id : '000000000000000000000000'} />;
}
