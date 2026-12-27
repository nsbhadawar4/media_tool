import type { ReactNode } from 'react';
import { enforcePage } from '@/lib/server/pageAccess';

/**
 * Closes a page an administrator hid (Admin → Manage Pages) on the server: a typed address redirects
 * to a page that is open. Used by the layout of every registered page folder.
 */
export async function PageGate({ route, children }: { route: string; children: ReactNode }) {
  await enforcePage(route);
  return children;
}
