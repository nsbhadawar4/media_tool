import { Suspense } from 'react';
import { PageManager } from '@/components/admin/pages/PageManager';

/** /admin/pages?page=…: Manage Pages — select a page, enable or disable it, and manage its sections. */
export default function AdminPagesPage() {
  // The selected page is read from the address, in the browser.
  return (
    <Suspense>
      <PageManager />
    </Suspense>
  );
}
