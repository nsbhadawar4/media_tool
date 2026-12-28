import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ALL_PAGES_OPEN, isPathOpen, type PageAccess } from '@/lib/navigation/pageAccess';
import { loadBackend } from './backend';

const SESSION_COOKIE_NAME = process.env.NEXT_PUBLIC_SESSION_COOKIE_NAME ?? 'mt_session';

/**
 * Which user pages are closed to whoever sent this request, read from the database in-process. The
 * session is verified by the backend (never the unverified role hint in the cookie), so only a real
 * administrator gets past a hidden page. Once per request.
 *
 * If it can't be read (database down) nothing is treated as hidden, like the rest of the managed
 * content; the API, which needs the same database, refuses everything by itself then. The exception is the
 * one adult page rendered on the server: it stays closed to anyone signed in while their age is unknown.
 */
export const getPageAccess = cache(async (): Promise<PageAccess> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  try {
    const backend = await loadBackend();
    await backend.ensureDatabase();
    return await backend.publicContent.pageAccess(token);
  } catch (err) {
    console.error(`[pages] visibility could not be read: ${err instanceof Error ? err.message : String(err)}`);
    return token ? { ...ALL_PAGES_OPEN, hidden: ['/knowledge'] } : ALL_PAGES_OPEN;
  }
});

/** Sends the request elsewhere when this page is closed to them: hidden by an administrator, or not for their age. Call before rendering or reading its content. */
export async function enforcePage(route: string): Promise<void> {
  const access = await getPageAccess();
  if (!isPathOpen(access, route)) redirect(access.home);
}
