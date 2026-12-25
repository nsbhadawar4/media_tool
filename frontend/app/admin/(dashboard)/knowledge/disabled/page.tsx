'use client';

import { KnowledgeList } from '@/components/admin/knowledge/KnowledgeList';

/** /admin/knowledge/disabled — the Disabled tab (switched off, not archived). */
export default function AdminKnowledgeDisabledPage() {
  return <KnowledgeList view="disabled" />;
}
