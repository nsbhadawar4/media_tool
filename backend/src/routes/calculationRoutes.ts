import { Router } from 'express';
import * as calculations from '../controllers/calculationController';
import { requireAuth } from '../middleware/auth';
import { billUpload } from '../middleware/billUpload';
import { requirePage } from '../middleware/pageAccess';
import { billScanRateLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import {
  addItemSchema,
  calculationIdParamSchema,
  calculationItemParamSchema,
  completeCalculationSchema,
  createCalculationSchema,
  listCalculationsQuerySchema,
  updateCalculationSchema,
  updateItemSchema,
} from '../validators/calculationValidators';

const router = Router();
/** Everything here is for users aged 18 and over (the page's `audience`), and only while the page is open. */
router.use(requireAuth, requirePage('calculations'));

const one = validate({ params: calculationIdParamSchema });
const item = validate({ params: calculationItemParamSchema });

router.get('/', validate({ query: listCalculationsQuerySchema }), calculations.list);
router.post('/', validate({ body: createCalculationSchema }), calculations.create);
router.post('/scan', billScanRateLimiter, billUpload, validate({ body: createCalculationSchema }), calculations.scan);

router.get('/:id', one, calculations.get);
router.patch('/:id', one, validate({ body: updateCalculationSchema }), calculations.update);
router.delete('/:id', one, calculations.trash);
router.post('/:id/restore', one, calculations.restore);
router.delete('/:id/permanent', one, calculations.deleteForever);
router.get('/:id/file', one, calculations.file);
router.post('/:id/bill', one, billScanRateLimiter, billUpload, calculations.attachBill);
router.post('/:id/process', one, billScanRateLimiter, calculations.process);
router.post('/:id/recalculate', one, calculations.recalculate);
router.post('/:id/complete', one, validate({ body: completeCalculationSchema }), calculations.complete);
router.post('/:id/duplicate', one, calculations.duplicate);
router.post('/:id/archive', one, calculations.archive);
router.post('/:id/unarchive', one, calculations.unarchive);

router.post('/:id/items', one, validate({ body: addItemSchema }), calculations.addItem);
router.patch('/:id/items/:itemId', item, validate({ body: updateItemSchema }), calculations.updateItem);
router.delete('/:id/items/:itemId', item, calculations.deleteItem);
router.post('/:id/items/:itemId/restore', item, calculations.restoreItem);
router.delete('/:id/items/:itemId/permanent', item, calculations.deleteItemForever);

export default router;
