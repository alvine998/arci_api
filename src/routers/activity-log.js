import { Router } from 'express';
import * as activityLog from '../controllers/activity-log.js';
import {
  requirePermission,
  requireProfile,
  requireSession,
} from '../middleware/access.js';

const router = Router();
router.use(
  '/admin/activity-logs',
  requireSession,
  requireProfile,
  requirePermission('logs:read'),
);
router.get('/admin/activity-logs', activityLog.adminList);

export default router;
