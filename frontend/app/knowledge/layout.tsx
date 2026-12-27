import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';
import { MarketingShell } from '@/components/marketing/MarketingShell';

/** /knowledge/…: the Knowledge Hub inside the public site's header and footer. */
export default function HistoryLayout({ children }: { children: ReactNode }) {
  return (
    <PageGate route="/knowledge">
      <MarketingShell>{children}</MarketingShell>
    </PageGate>
  );
}
