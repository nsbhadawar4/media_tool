'use client';

import { KnowledgeList } from '@/components/admin/knowledge/KnowledgeList';

/** /admin/knowledge/published — the Published tab. */
export default function AdminKnowledgePublishedPage() {
  return <KnowledgeList view="published" />;
}
