import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';
import { SectionGate } from '@/components/content/SectionGate';

/** /games/*: open while Games is on (Admin → Manage Games). */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <PageGate route="/games">
      <SectionGate section="games" name="Games">
        {children}
      </SectionGate>
    </PageGate>
  );
}
