import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';

/** /dashboard: open while it is visible in Admin → Manage Pages. */
export default function Layout({ children }: { children: ReactNode }) {
  return <PageGate route="/dashboard">{children}</PageGate>;
}
