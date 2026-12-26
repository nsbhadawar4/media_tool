import { Suspense } from 'react';
import { KnowledgeList } from '@/components/admin/knowledge/KnowledgeList';

/** /admin/knowledge — Knowledge Articles: every article, with its tabs and filters (?view= picks the tab). */
export default function AdminKnowledgePage() {
  return (
    <Suspense>
      <KnowledgeList />
    </Suspense>
  );
}
