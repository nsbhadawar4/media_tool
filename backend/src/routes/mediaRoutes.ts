import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requireMediaAccess } from '../middleware/mediaAccess';
import { requirePage } from '../middleware/pageAccess';
import { validate } from '../middleware/validate';
import { uploadMedia as uploadMiddleware, uploadPosterImage } from '../middleware/upload';
import {
  listMedia,
  getMedia,
  uploadMedia,
  updateMedia,
  moveMedia,
  deleteMedia,
  restoreMedia,
  streamMedia,
  streamThumbnail,
  downloadMedia,
  bulkDeleteMedia,
  bulkMoveMedia,
} from '../controllers/mediaController';
import {
  mediaIdParamSchema,
  updateMediaSchema,
  moveMediaSchema,
  listMediaQuerySchema,
  bulkDeleteMediaSchema,
  bulkMoveMediaSchema,
} from '../validators/mediaValidators';
import { presignUpload, commitUpload, uploadThumbnail } from '../controllers/uploadController';
import { presignUploadSchema, commitUploadSchema } from '../validators/uploadValidators';

const router = Router();

/** Every file endpoint belongs to the storage pages: closed with them, and to anyone under 18. */
const storageOpen = requirePage('manage-storage');
const owner = [requireAuth, storageOpen];

// Streamed directly by <img>/<video> src and download links — authenticated via a
// scoped token or the session cookie, not the standard requireAuth chain.
router.get('/:id/raw', validate({ params: mediaIdParamSchema }), requireMediaAccess, storageOpen, streamMedia);
router.get('/:id/thumb', validate({ params: mediaIdParamSchema }), requireMediaAccess, storageOpen, streamThumbnail);
router.get('/:id/download', validate({ params: mediaIdParamSchema }), requireMediaAccess, storageOpen, downloadMedia);

// Registered ahead of the `/:id` routes so "bulk" is never parsed as a media id.
router.post('/bulk/delete', owner, validate({ body: bulkDeleteMediaSchema }), bulkDeleteMedia);
router.post('/bulk/move', owner, validate({ body: bulkMoveMediaSchema }), bulkMoveMedia);

// Direct-to-bucket upload, in two steps. Ahead of `/:id` for the same reason as `/bulk`.
router.post('/presign', owner, validate({ body: presignUploadSchema }), presignUpload);
router.post('/commit', owner, validate({ body: commitUploadSchema }), commitUpload);

router.get('/', owner, validate({ query: listMediaQuerySchema }), listMedia);
router.get('/:id', owner, validate({ params: mediaIdParamSchema }), getMedia);
router.post('/upload', owner, uploadMiddleware, uploadMedia);
router.patch(
  '/:id',
  owner,
  validate({ params: mediaIdParamSchema, body: updateMediaSchema }),
  updateMedia,
);
router.post(
  '/:id/move',
  owner,
  validate({ params: mediaIdParamSchema, body: moveMediaSchema }),
  moveMedia,
);
router.delete('/:id', owner, validate({ params: mediaIdParamSchema }), deleteMedia);
router.post('/:id/restore', owner, validate({ params: mediaIdParamSchema }), restoreMedia);
router.post(
  '/:id/thumbnail',
  owner,
  validate({ params: mediaIdParamSchema }),
  uploadPosterImage,
  uploadThumbnail,
);

export default router;
