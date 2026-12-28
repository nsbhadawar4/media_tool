import type { NextFunction, Request, Response } from 'express';
import { USER_PAGES } from '../content/userPages';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { closedPageKeys, hiddenPageKeys } from '../services/pageVisibility';
import { identifyUser } from './auth';

/**
 * Refuses the data of a page that is closed to the caller — hidden by an administrator (Admin → Manage
 * Pages), or not for their age — so the API can't be used to read what the page doesn't show. The age
 * comes from the account behind the session, never from the request. Administrators are never refused.
 *
 * Files and folders are shared by several pages (Storage, Folders, Media, Documents, uploads), so all
 * of their endpoints ask for 'manage-storage', which those pages belong to.
 */
export const requirePage = (pageKey: string) => {
  const page = USER_PAGES.find((p) => p.pageKey === pageKey);
  if (!page) throw new Error(`requirePage: unknown page "${pageKey}"`);

  return asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      // Public endpoints don't identify anyone: find out who is asking only when it matters.
      if (page.audience === 'all' && !(await hiddenPageKeys()).has(pageKey)) return next();
      await new Promise<void>((resolve, reject) => {
        void identifyUser(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });
    }
    if (!(await closedPageKeys(req.user ?? null)).has(pageKey)) return next();
    if (req.user && req.user.audience === null && page.audience !== 'all' && !(await hiddenPageKeys()).has(pageKey)) {
      throw new AppError('Add your age to your account to use this page', 403, undefined, 'AGE_REQUIRED');
    }
    throw AppError.forbidden('This page is not available right now');
  });
};
