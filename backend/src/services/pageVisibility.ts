import { PageConfig } from '../models/PageConfig';
import { User, type UserRole } from '../models/User';
import { LANDING_ROUTE, USER_PAGES } from '../content/userPages';
import { verifySessionToken } from './tokenService';
import { isSessionRevoked } from './sessionService';
import { logger } from '../utils/logger';

/**
 * Page visibility: the one place that decides which user pages are open, for the API middleware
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
    USER_PAGES.map(({ pageKey, title, description, route, icon, category, sortOrder }) => ({
      updateOne: {
        filter: { pageKey },
        update: {
          $set: { title, description, route, icon, category, sortOrder, isSystemPage: true },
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

/** Keys of the pages an administrator has hidden. */
export async function hiddenPageKeys(): Promise<Set<string>> {
  const rows = await PageConfig.find({ enabled: false }, { pageKey: 1 }).lean<{ pageKey: string }[]>();
  return new Set(rows.map((r) => r.pageKey));
}

/** Where visitors go while the landing page is hidden. */
const SIGN_IN_ROUTE = '/login';

/** Pages a signed-in user can be sent to: public ones belong to the website, not the user app. */
export const isAppPage = (page: { isPublic?: boolean }) => !page.isPublic;

export interface PageAccess {
  /** Addresses closed to this viewer ("/games"), with everything below them. */
  hidden: string[];
  /** Where to go instead: the first open page of the user app, or for visitors the website (sign-in while that is hidden). */
  home: string;
}

/** What is closed to someone with this role (null: not signed in). Administrators see every page. */
export async function pageAccessFor(role: UserRole | null): Promise<PageAccess> {
  const hidden = role === 'admin' ? new Set<string>() : await hiddenPageKeys();
  const closed = USER_PAGES.filter((p) => hidden.has(p.pageKey)).map((p) => p.route);
  const first = role ? USER_PAGES.find((p) => isAppPage(p) && !hidden.has(p.pageKey)) : undefined;
  return { hidden: closed, home: first?.route ?? (closed.includes(LANDING_ROUTE) ? SIGN_IN_ROUTE : LANDING_ROUTE) };
}

/**
 * The role behind a session cookie, verified the way requireAuth does (signature, active account,
 * token version, not signed out) but read-only: for server-rendered pages, which have no Express
 * request. Null for anyone without a live session.
 */
export async function sessionRole(token: string | undefined): Promise<UserRole | null> {
  if (!token) return null;
  let payload;
  try {
    payload = verifySessionToken(token);
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub, { role: 1, isActive: 1, tokenVersion: 1 }).lean<{ role: UserRole; isActive: boolean; tokenVersion?: number } | null>();
  if (!user?.isActive || (payload.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) return null;
  if (payload.sid && (await isSessionRevoked(payload.sid))) return null;
  return user.role;
}
