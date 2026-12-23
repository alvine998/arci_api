import { Router } from 'express';
import * as application from '../controllers/application.js';
import {
  requirePermission,
  requireProfile,
  requireSession,
} from '../middleware/access.js';

const router = Router();
router
  .route('/surveyor/application')
  .all(requireSession, requireProfile)
  .get(application.mine)
  .post(application.submit);
router.get(
  '/review/applications',
  requireSession,
  requireProfile,
  requirePermission('applications:read'),
  application.list,
);
router.patch(
  '/review/applications/:userId',
  requireSession,
  requireProfile,
  requirePermission('applications:review'),
  application.decide,
);

export default router;
