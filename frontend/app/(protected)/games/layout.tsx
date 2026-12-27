import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';
import { SectionGate } from '@/components/content/SectionGate';

/** /games/*: open while the page is visible (Admin → Manage Pages) and the "games" feature is on (/admin/content/sections). */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <PageGate route="/games">
      <SectionGate section="games" name="Games">
        {children}
      </SectionGate>
    </PageGate>
  );
}
