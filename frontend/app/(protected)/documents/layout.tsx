import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';

/** /documents: open while it is visible in Admin → Manage Pages. */
export default function Layout({ children }: { children: ReactNode }) {
  return <PageGate route="/documents">{children}</PageGate>;
}
