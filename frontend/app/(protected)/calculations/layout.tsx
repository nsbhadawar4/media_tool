import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';

/** /calculations: for users aged 18 and over, while it is visible in Admin → Manage Pages. */
export default function Layout({ children }: { children: ReactNode }) {
  return <PageGate route="/calculations">{children}</PageGate>;
}
