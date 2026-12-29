'use client';

import { CatalogManager } from '@/components/admin/content/CatalogManager';
import { SUBJECTS_INFO } from '@/components/admin/content/contentTypes';

/** /admin/content/subjects: the subjects, and which classes offer each one. */
export default function AdminSubjectsPage() {
  return <CatalogManager info={SUBJECTS_INFO} />;
}
