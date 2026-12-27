import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';
import { SectionGate } from '@/components/content/SectionGate';

/** /kid-games/*: open while the page is visible (Admin → Manage Pages) and the "kid-games" feature is on (/admin/content/sections). */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <PageGate route="/kid-games">
      <SectionGate section="kid-games" name="Kid Games">
        {children}
      </SectionGate>
    </PageGate>
  );
}
