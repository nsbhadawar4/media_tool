import type { ReactNode } from 'react';
import { PageGate } from '@/components/content/PageGate';

/**
 * /courses/*: the signed-in app's way into the classes. Open while the page is visible in Admin →
 * Manage Pages, whatever the Kid Games switch says — which classes it lists follows Manage Courses
 * alone (a class is listed while it is published and visible there).
 */
export default function Layout({ children }: { children: ReactNode }) {
  return <PageGate route="/courses">{children}</PageGate>;
}
