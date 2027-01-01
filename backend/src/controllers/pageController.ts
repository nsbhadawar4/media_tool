import type { Request, Response } from 'express';
import { Types } from 'mongoose';
import { PageConfig, type IPageConfig } from '../models/PageConfig';
import { USER_PAGES } from '../content/userPages';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { logActivity } from '../services/activityService';
import { getPublicCatalog, isSectionOn } from '../services/contentService';
import { ensurePagesSeeded, hiddenPageKeys, isAppPage, pageAccessFor } from '../services/pageVisibility';

type UpdatedBy = { name?: string; email?: string } | null;
type PageRow = Omit<IPageConfig, 'updatedBy'> & { updatedBy: UpdatedBy };

const registered = (pageKey: string) => USER_PAGES.find((p) => p.pageKey === pageKey);

function serializePage(page: PageRow, featureOff: boolean, parentOff: string | null) {
  return {
    pageKey: page.pageKey,
    title: page.title,
    description: page.description,
    route: page.route,
    icon: page.icon,
    category: page.category,
    /** Which signed-in users it is for: 'all', 'adult' (18+) or 'minor' (under 18). Fixed by the app, shown to the administrator. */
    audience: registered(page.pageKey)?.audience ?? 'all',
    // A feature's page is open exactly while its feature is on (Manage Games).
    enabled: registered(page.pageKey)?.section ? !featureOff : page.enabled,
    sortOrder: page.sortOrder,
    isSystemPage: page.isSystemPage,
    /** The page it belongs to, when that one is hidden and closes this one with it. */
    closedBy: parentOff,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    updatedBy: page.updatedBy ? { name: page.updatedBy.name ?? null, email: page.updatedBy.email ?? null } : null,
  };
}

/** The title of the hidden page this one closes with, or null. */
const closedBy = (pageKey: string, hidden: ReadonlySet<string>): string | null => {
  const parent = registered(pageKey)?.parent;
  return parent && hidden.has(parent) ? registered(parent)!.title : null;
};

async function featureOffKeys(): Promise<Set<string>> {
  const catalog = await getPublicCatalog();
  return new Set(USER_PAGES.filter((p) => p.section && !isSectionOn(catalog, p.section)).map((p) => p.pageKey));
}

/** GET /api/admin/pages: every user-facing page with its state. */
export const listPages = asyncHandler(async (_req: Request, res: Response) => {
  await ensurePagesSeeded();
  const [pages, off, hidden] = await Promise.all([
    // Registered pages only: a page removed from the app leaves the list with it.
    PageConfig.find({ pageKey: { $in: USER_PAGES.map((p) => p.pageKey) } })
      .sort({ sortOrder: 1 })
      .populate('updatedBy', 'name email')
      .lean<PageRow[]>(),
    featureOffKeys(),
    hiddenPageKeys(),
  ]);
  sendSuccess(res, pages.map((p) => serializePage(p, off.has(p.pageKey), closedBy(p.pageKey, hidden))));
});

/** PATCH /api/admin/pages/:pageKey { enabled }: shows or hides one page for normal users; audited. */
export const setPageEnabled = asyncHandler(async (req: Request, res: Response) => {
  const { enabled } = req.body as { enabled: boolean };
  const { pageKey } = req.params;
  const target = registered(pageKey);
  if (!target) throw AppError.notFound('Page not found');
  if (target.section) throw AppError.conflict(`${target.title} is switched on and off in Manage Games.`);
  await ensurePagesSeeded();

  if (!enabled && isAppPage(target) && target.audience === 'all') {
    // Someone who signs in has to arrive somewhere, whatever their age. Games doesn't count: Manage Games can close it.
    const others = USER_PAGES.filter((p) => isAppPage(p) && !p.section && p.audience === 'all' && p.pageKey !== pageKey).map((p) => p.pageKey);
    if (!(await PageConfig.exists({ pageKey: { $in: others }, enabled: true }))) {
      throw AppError.conflict('This is the last page every user can open. Enable another page before disabling this one.');
    }
  }

  // Conditional on an actual change, so a repeated click isn't a second audit entry.
  const changed = await PageConfig.findOneAndUpdate({ pageKey, enabled: !enabled }, { $set: { enabled, updatedBy: new Types.ObjectId(req.user!.id) } }, { returnDocument: 'after' });
  if (changed) {
    await logActivity(req, {
      action: enabled ? 'page_enabled' : 'page_disabled',
      targetType: 'content',
      targetId: changed._id,
      targetName: changed.title,
      message: `${enabled ? 'Enabled' : 'Disabled'} page “${changed.title}”`,
      metadata: { page: pageKey, route: changed.route, previous: !enabled, next: enabled },
    });
  }
  const page = await PageConfig.findOne({ pageKey }).populate('updatedBy', 'name email').lean<PageRow>();
  if (!page) throw AppError.notFound('Page not found');
  sendSuccess(res, serializePage(page, (await featureOffKeys()).has(pageKey), closedBy(pageKey, await hiddenPageKeys())), 200, undefined, enabled ? 'Page enabled successfully' : 'Page disabled successfully');
});

/** GET /api/pages/access: which pages are closed to the signed-in account, for its navigation. */
export const getPageAccess = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  sendSuccess(res, await pageAccessFor(req.user!));
});
