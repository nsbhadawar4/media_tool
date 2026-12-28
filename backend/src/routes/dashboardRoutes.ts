import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requirePage } from '../middleware/pageAccess';
import { getStats, getRecent, getStorage } from '../controllers/dashboardController';

const router = Router();
router.use(requireAuth);

// File totals: the dashboard, the sidebar and Settings show them, all while storage is open.
router.get('/stats', requirePage('manage-storage'), getStats);
router.get('/recent', requirePage('dashboard'), getRecent);
router.get('/storage', requirePage('manage-storage'), getStorage);

export default router;
