import { PageConfig } from '../models/PageConfig';
import { User, type UserRole } from '../models/User';
import { LANDING_ROUTE, USER_PAGES } from '../content/userPages';
import { allowsAudience, audienceOf, type AgeFields, type Audience } from '../utils/audience';
import { verifySessionToken } from './tokenService';
import { isSessionRevoked } from './sessionService';
import { logger } from '../utils/logger';

/**
 * Page visibility: the one place that decides which user pages are open — switched on by the
 * administrator AND meant for the viewer's age — for the API middleware
 * (middleware/pageAccess.ts), the server-rendered pages and the app's navigation alike.
 *
 * Hidden pages are read from the database every time, not cached: a page must close the moment an
 * administrator hides it, on every server instance. It is one small query on a handful of documents.
 * A page with no document yet is open, so introducing this hides nothing.
 */

let seeding: Promise<void> | null = null;

/**
 * Adds a document for every registered page that has none (open), and refreshes what the code owns on
 * the others. Never touches `enabled` on an existing one. Once per process, and again only when documents
 * have gone missing since (a restored or cleaned database), so the admin list is never left empty.
 */
export async function ensurePagesSeeded(): Promise<void> {
  const done = seeding;
  if (done) {
    await done;
    const stored = await PageConfig.countDocuments({ pageKey: { $in: USER_PAGES.map((p) => p.pageKey) } });
    if (stored < USER_PAGES.length && seeding === done) seeding = null;
  }
  seeding ??= seedPages().catch((err: unknown) => {
    seeding = null; // try again on the next request
    throw err;
  });
  return seeding;
}

export async function seedPages(): Promise<void> {
  const now = new Date();
  const result = await PageConfig.bulkWrite(
    USER_PAGES.map(({ pageKey, title, description, route, icon, category, sortOrder, audience }) => ({
      updateOne: {
        filter: { pageKey },
        update: {
          $set: { title, description, route, icon, category, sortOrder, audience, isSystemPage: true },
          $setOnInsert: { enabled: true, updatedBy: null, createdAt: now, updatedAt: now },
        },
        upsert: true,
        // "Last updated" means switched by an administrator, not refreshed by a deployment.
        timestamps: false,
      },
    })),
    { ordered: false },
  );
  if (result.upsertedCount) logger.info(`pages: added ${result.upsertedCount} page settings`);
}

/**
 * Keys of the pages an administrator has hidden, with the pages that belong to them (UserPage.parent).
 * Games and Kid Games are never among them: their feature's switch closes them (`section`), so that one
 * page never has two switches.
 */
export async function hiddenPageKeys(): Promise<Set<string>> {
  const rows = await PageConfig.find({ enabled: false }, { pageKey: 1 }).lean<{ pageKey: string }[]>();
  const hidden = new Set(rows.map((r) => r.pageKey));
  for (const p of USER_PAGES) if (p.section) hidden.delete(p.pageKey);
  for (const p of USER_PAGES) if (p.parent && hidden.has(p.parent)) hidden.add(p.pageKey);
  return hidden;
}

/** The signed-in account a page is decided for. */
export interface PageViewer {
  role: UserRole;
  audience: Audience | null;
}

/** Keys of the pages closed to this viewer (null: signed out). Administrators see every page. */
export async function closedPageKeys(viewer: PageViewer | null): Promise<Set<string>> {
  if (viewer?.role === 'admin') return new Set();
  const closed = await hiddenPageKeys();
  // Visitors have no known age: a website page with an age limit is closed to them, unless it is open to
  // visitors. (Pages of the user app are not listed for them; those send visitors to sign in by themselves.)
  for (const p of USER_PAGES) {
    const applies = viewer ? true : p.isPublic && !p.openToVisitors;
    if (applies && !allowsAudience(p.audience, viewer?.audience ?? null)) closed.add(p.pageKey);
  }
  return closed;
}

/** Where visitors go while the landing page is hidden. */
const SIGN_IN_ROUTE = '/login';

/** Pages a signed-in user can be sent to: the website's own are not part of the user app. */
export const isAppPage = (page: { isPublic?: boolean }) => !page.isPublic;

export interface PageAccess {
  /** Addresses closed to this viewer ("/games"), with everything below them. */
  hidden: string[];
  /** Where to go instead: the first open page of the user app, or for visitors the website (sign-in while that is hidden). */
  home: string;
}

/** What is closed to this viewer (null: not signed in), as addresses. */
export async function pageAccessFor(viewer: PageViewer | null): Promise<PageAccess> {
  const hidden = await closedPageKeys(viewer);
  const closed = USER_PAGES.filter((p) => hidden.has(p.pageKey)).map((p) => p.route);
  // Never a page its feature may have closed (Games): setPageEnabled keeps another one open.
  const first = viewer ? USER_PAGES.find((p) => isAppPage(p) && !p.section && !hidden.has(p.pageKey)) : undefined;
  return { hidden: closed, home: first?.route ?? (closed.includes(LANDING_ROUTE) ? SIGN_IN_ROUTE : LANDING_ROUTE) };
}

/**
 * The account behind a session cookie, verified the way requireAuth does (signature, active account,
 * token version, not signed out) but read-only: for server-rendered pages, which have no Express
 * request. Null for anyone without a live session.
 */
export async function sessionViewer(token: string | undefined): Promise<PageViewer | null> {
  if (!token) return null;
  let payload;
  try {
    payload = verifySessionToken(token);
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub, { role: 1, isActive: 1, tokenVersion: 1, age: 1, ageRecordedAt: 1 }).lean<(AgeFields & { role: UserRole; isActive: boolean; tokenVersion?: number }) | null>();
  if (!user?.isActive || (payload.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) return null;
  if (payload.sid && (await isSessionRevoked(payload.sid))) return null;
  return { role: user.role, audience: audienceOf(user) };
}
