import type { ReactNode } from 'react';
import { MarketingShell } from '@/components/marketing/MarketingShell';

/** /knowledge/…: the Knowledge Hub inside the public site's header and footer. */
export default function HistoryLayout({ children }: { children: ReactNode }) {
  return <MarketingShell>{children}</MarketingShell>;
}
