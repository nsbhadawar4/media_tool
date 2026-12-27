import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { hiddenPageKeys } from '../services/pageVisibility';
import { identifyUser } from './auth';

/**
 * Refuses the data of a page an administrator has hidden (Admin → Manage Pages), so the API can't be
 * used to read what the page no longer shows. Administrators are never refused.
 *
 * Only for endpoints that serve that one page. Files and folders are shared by several pages (Media,
 * Documents, Folders, uploads) and stay available to their owner.
 */
export const requirePage = (pageKey: string) =>
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    if (!(await hiddenPageKeys()).has(pageKey)) return next();
    // Public endpoints don't identify anyone: find out only now that it matters.
    if (!req.user) {
      await new Promise<void>((resolve, reject) => {
        void identifyUser(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });
    }
    if (req.user?.role === 'admin') return next();
    throw AppError.forbidden('This page is not available right now');
  });
