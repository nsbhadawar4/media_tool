import { Router } from 'express';
import { enquiryRateLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { getPublicCatalog, isSectionOn } from '../services/contentService';
import { sendEnquiry } from '../services/enquiryService';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { enquirySchema, type EnquiryInput } from '../validators/enquiryValidators';

const router = Router();

/** Public: the Contact page's enquiry form. Closed while that page is switched off. Validated first, so a typo doesn't use up an attempt. */
router.post(
  '/',
  validate({ body: enquirySchema }),
  enquiryRateLimiter,
  asyncHandler(async (req, res) => {
    if (!isSectionOn(await getPublicCatalog(), 'contact')) throw AppError.notFound();
    const enquiry = req.body as EnquiryInput;
    // A filled-in hidden field is a bot: same answer, nothing sent.
    if (!enquiry.website) await sendEnquiry(enquiry);
    sendSuccess(res, null, 201, undefined, 'Your message has been sent.');
  }),
);

export default router;
