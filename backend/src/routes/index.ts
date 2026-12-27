import { Router } from 'express';
import authRoutes from './authRoutes';
import folderRoutes from './folderRoutes';
import mediaRoutes from './mediaRoutes';
import trashRoutes from './trashRoutes';
import dashboardRoutes from './dashboardRoutes';
import activityRoutes from './activityRoutes';
import searchRoutes from './searchRoutes';
import adminRoutes from './adminRoutes';
import healthRoutes from './healthRoutes';
import kidGameRoutes from './kidGameRoutes';
import reviewRoutes from './reviewRoutes';
import contentRoutes from './contentRoutes';
import progressRoutes from './progressRoutes';
import settingsRoutes from './settingsRoutes';
import enquiryRoutes from './enquiryRoutes';
import pageRoutes from './pageRoutes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/folders', folderRoutes);
router.use('/media', mediaRoutes);
router.use('/trash', trashRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/activity', activityRoutes);
router.use('/search', searchRoutes);
router.use('/admin', adminRoutes);
router.use('/health', healthRoutes);
router.use('/kid-games', kidGameRoutes);
router.use('/reviews', reviewRoutes);
router.use('/content', contentRoutes);
router.use('/progress', progressRoutes);
router.use('/settings', settingsRoutes);
router.use('/enquiries', enquiryRoutes);
router.use('/pages', pageRoutes);

export default router;
