import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requirePage } from '../middleware/pageAccess';
import { getStats, getRecent, getStorage } from '../controllers/dashboardController';

const router = Router();
router.use(requireAuth);

// Totals: also shown in the sidebar and in Settings, so they belong to no single page.
router.get('/stats', getStats);
router.get('/recent', requirePage('dashboard'), getRecent);
router.get('/storage', requirePage('manage-storage'), getStorage);

export default router;
