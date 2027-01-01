import type { NextFunction, Request, Response } from 'express';
import multer, { MulterError } from 'multer';
import { AppError } from '../utils/AppError';
import { assertSafeFilename } from '../utils/filenameSafety';
import { unsupportedBill } from '../services/calculations/calculationService';

/** Under the 4.5 MB a serverless request may carry. The app makes photos smaller before sending them. */
export const MAX_BILL_BYTES = 4 * 1024 * 1024;

const receive = multer({
  storage: multer.memoryStorage(),
  fileFilter: (_req, file, cb) => {
    try {
      assertSafeFilename(file.originalname);
    } catch {
      return cb(unsupportedBill());
    }
    return /\.(jpe?g|png|webp|pdf)$/i.test(file.originalname) ? cb(null, true) : cb(unsupportedBill());
  },
  limits: { fileSize: MAX_BILL_BYTES, files: 1, fields: 5 },
}).single('bill');

/** One bill (field `bill`), held in memory: a private photo is never left on a disk by a request that ends early. */
export function billUpload(req: Request, res: Response, next: NextFunction): void {
  receive(req, res, (err: unknown) => {
    if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') return next(AppError.tooLarge('This file is too big. Please upload one up to 4 MB.', 'FILE_TOO_LARGE'));
    if (err) return next(err);
    if (!req.file) return next(AppError.badRequest('Please choose a photo of your bill.', undefined, 'NO_FILE'));
    return next();
  });
}
