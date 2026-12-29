import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';
import { SectionGate } from '@/components/content/SectionGate';

/** /kid-games/*: open while Kid Games is on (Admin → Manage Games). */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <PageGate route="/kid-games">
      <SectionGate section="kid-games" name="Kid Games">
        {children}
      </SectionGate>
    </PageGate>
  );
}
