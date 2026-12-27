import type { Request, Response } from 'express';
import { Types } from 'mongoose';
import { PageConfig, type IPageConfig } from '../models/PageConfig';
import { USER_PAGES } from '../content/userPages';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { logActivity } from '../services/activityService';
import { getPublicCatalog, isSectionOn } from '../services/contentService';
import { ensurePagesSeeded, isAppPage, pageAccessFor } from '../services/pageVisibility';

type UpdatedBy = { name?: string; email?: string } | null;
type PageRow = Omit<IPageConfig, 'updatedBy'> & { updatedBy: UpdatedBy };

function serializePage(page: PageRow, featureOff: boolean) {
  return {
    pageKey: page.pageKey,
    title: page.title,
    description: page.description,
    route: page.route,
    icon: page.icon,
    category: page.category,
    enabled: page.enabled,
    sortOrder: page.sortOrder,
    isSystemPage: page.isSystemPage,
    /** Its feature is switched off under Content, which closes the page whatever is set here. */
    featureOff,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    updatedBy: page.updatedBy ? { name: page.updatedBy.name ?? null, email: page.updatedBy.email ?? null } : null,
  };
}

async function featureOffKeys(): Promise<Set<string>> {
  const catalog = await getPublicCatalog();
  return new Set(USER_PAGES.filter((p) => p.section && !isSectionOn(catalog, p.section)).map((p) => p.pageKey));
}

/** GET /api/admin/pages: every user-facing page with its state. */
export const listPages = asyncHandler(async (_req: Request, res: Response) => {
  await ensurePagesSeeded();
  const [pages, off] = await Promise.all([
    // Registered pages only: a page removed from the app leaves the list with it.
    PageConfig.find({ pageKey: { $in: USER_PAGES.map((p) => p.pageKey) } })
      .sort({ sortOrder: 1 })
      .populate('updatedBy', 'name email')
      .lean<PageRow[]>(),
    featureOffKeys(),
  ]);
  sendSuccess(res, pages.map((p) => serializePage(p, off.has(p.pageKey))));
});

/** PATCH /api/admin/pages/:pageKey { enabled }: shows or hides one page for normal users; audited. */
export const setPageEnabled = asyncHandler(async (req: Request, res: Response) => {
  const { enabled } = req.body as { enabled: boolean };
  const { pageKey } = req.params;
  const registered = USER_PAGES.find((p) => p.pageKey === pageKey);
  if (!registered) throw AppError.notFound('Page not found');
  await ensurePagesSeeded();

  if (!enabled && isAppPage(registered)) {
    // Someone who signs in has to arrive somewhere.
    const others = USER_PAGES.filter((p) => isAppPage(p) && p.pageKey !== pageKey).map((p) => p.pageKey);
    if (!(await PageConfig.exists({ pageKey: { $in: others }, enabled: true }))) {
      throw AppError.conflict('This is the last visible page. Show another page before hiding it.');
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
  sendSuccess(res, serializePage(page, (await featureOffKeys()).has(pageKey)), 200, undefined, enabled ? 'Page enabled successfully' : 'Page hidden successfully');
});

/** GET /api/pages/access: which pages are closed to the signed-in account, for its navigation. */
export const getPageAccess = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  sendSuccess(res, await pageAccessFor(req.user!.role));
});
