import { Router } from 'express';
import * as application from '../controllers/application.js';
import {
  requireSession,
  requireProfile,
  requireReviewer,
} from '../middleware/access.js';

const router = Router();
router
  .route('/surveyor/application')
  .all(requireSession, requireProfile)
  .get(application.mine)
  .post(application.submit);
router.use('/review', requireSession, requireProfile, requireReviewer);
router.get('/review/applications', application.list);
router.patch('/review/applications/:userId', application.decide);

export default router;
