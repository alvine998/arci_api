import { Router } from 'express';
import * as survey from '../controllers/survey.js';
import {
  requireSession,
  requireProfile,
  requireSurveyor,
} from '../middleware/access.js';

const router = Router();
router.get('/surveys', survey.catalog);
router.post(
  '/surveys/:id/responses',
  requireSession,
  requireProfile,
  survey.respond,
);
router.use('/studio', requireSession, requireProfile, requireSurveyor);
router.get('/studio', survey.studio);
router.post('/studio', survey.publish);
router.get('/studio/:id', survey.results);
router.patch('/studio/:id', survey.toggle);

export default router;
