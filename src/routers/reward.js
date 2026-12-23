import { Router } from 'express';
import * as reward from '../controllers/reward.js';
import {
  requirePermission,
  requireProfile,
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

const canReadRewards = [
  requireSession,
  requireProfile,
  requirePermission('rewards:read'),
];
const canManageRewards = [
  requireSession,
  requireProfile,
  requirePermission('rewards:manage'),
];
const canReviewRedemptions = [
  requireSession,
  requireProfile,
  requirePermission('redemptions:review'),
];

router
  .route('/admin/rewards')
  .get(...canReadRewards, reward.adminListRewards)
  .post(...canManageRewards, reward.adminCreateReward);
router
  .route('/admin/rewards/:id')
  .patch(...canManageRewards, reward.adminUpdateReward)
  .delete(...canManageRewards, reward.adminDeleteReward);

router
  .route('/admin/reward-rules')
  .get(...canReadRewards, reward.adminListRules)
  .post(...canManageRewards, reward.adminCreateRule);
router
  .route('/admin/reward-rules/:id')
  .patch(...canManageRewards, reward.adminUpdateRule)
  .delete(...canManageRewards, reward.adminDeleteRule);

router.get('/admin/redemptions', ...canReadRewards, reward.adminListRedemptions);
router.patch(
  '/admin/redemptions/:id',
  ...canReviewRedemptions,
  reward.adminUpdateRedemption,
);

export default router;
