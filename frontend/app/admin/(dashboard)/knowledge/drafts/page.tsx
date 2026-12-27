import { Suspense } from 'react';
import { KnowledgeList } from '@/components/admin/knowledge/KnowledgeList';

/** /admin/knowledge/drafts — the Knowledge Hub's own drafts, and nothing else. */
export default function AdminKnowledgeDraftsPage() {
  return (
    <Suspense>
      <KnowledgeList drafts />
    </Suspense>
  );
}
