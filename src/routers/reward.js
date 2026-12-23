import { Router } from 'express';
import * as reward from '../controllers/reward.js';
import {
  requireProfile,
  requireReviewer,
  requireSession,
} from '../middleware/access.js';

const router = Router();

router.get('/rewards', reward.listPublic);
router.get('/reward-rules', reward.listPublicRulesHandler);
router.get(
  '/rewards/redemptions',
  requireSession,
  requireProfile,
  reward.myRedemptions,
);
router.post(
  '/rewards/:id/redeem',
  requireSession,
  requireProfile,
  reward.redeem,
);

router.use('/admin', requireSession, requireProfile, requireReviewer);
router
  .route('/admin/rewards')
  .get(reward.adminListRewards)
  .post(reward.adminCreateReward);
router
  .route('/admin/rewards/:id')
  .patch(reward.adminUpdateReward)
  .delete(reward.adminDeleteReward);

router
  .route('/admin/reward-rules')
  .get(reward.adminListRules)
  .post(reward.adminCreateRule);
router
  .route('/admin/reward-rules/:id')
  .patch(reward.adminUpdateRule)
  .delete(reward.adminDeleteRule);

router.get('/admin/redemptions', reward.adminListRedemptions);
router.patch('/admin/redemptions/:id', reward.adminUpdateRedemption);

export default router;
