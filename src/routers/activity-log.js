import { Router } from 'express';
import * as activityLog from '../controllers/activity-log.js';
import {
  requireProfile,
  requireReviewer,
  requireSession,
} from '../middleware/access.js';

const router = Router();
router.use(
  '/admin/activity-logs',
  requireSession,
  requireProfile,
  requireReviewer,
);
router.get('/admin/activity-logs', activityLog.adminList);

export default router;
