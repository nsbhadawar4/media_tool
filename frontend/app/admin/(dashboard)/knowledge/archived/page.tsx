'use client';

import { KnowledgeList } from '@/components/admin/knowledge/KnowledgeList';

/** /admin/knowledge/archived — the Archived tab: restore or delete permanently. */
export default function AdminKnowledgeArchivedPage() {
  return <KnowledgeList view="archived" />;
}
