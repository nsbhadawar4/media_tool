'use client';

import { KnowledgeList } from '@/components/admin/knowledge/KnowledgeList';

/** /admin/knowledge/featured — every featured article (not archived). */
export default function AdminKnowledgeFeaturedPage() {
  return <KnowledgeList view="all" featuredOnly />;
}
