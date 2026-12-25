'use client';

import { KnowledgeList } from '@/components/admin/knowledge/KnowledgeList';

/** /admin/knowledge/drafts — the Drafts tab. */
export default function AdminKnowledgeDraftsPage() {
  return <KnowledgeList view="draft" />;
}
