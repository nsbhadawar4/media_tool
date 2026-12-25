'use client';

import { KnowledgeList } from '@/components/admin/knowledge/KnowledgeList';

/** /admin/knowledge — Knowledge Hub: every article that isn't archived, with the hub's figures. */
export default function AdminKnowledgePage() {
  return <KnowledgeList view="all" />;
}
