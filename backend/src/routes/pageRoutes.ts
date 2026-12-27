import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { getPageAccess } from '../controllers/pageController';

const router = Router();

router.get('/access', requireAuth, getPageAccess);

export default router;
