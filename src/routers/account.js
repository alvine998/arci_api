import { Router } from 'express';
import * as account from '../controllers/account.js';
import {
  requirePermission,
  requireProfile,
  requireSession,
} from '../middleware/access.js';

const router = Router();
router.get('/account', requireSession, account.account);
router.put('/account/onboarding', requireSession, account.onboard);
router.patch('/account', requireSession, requireProfile, account.update);
router.get('/activity', requireSession, requireProfile, account.activity);

router.get(
  '/admin/rbac',
  requireSession,
  requireProfile,
  requirePermission('users:read'),
  account.adminRbacInfo,
);
router.post(
  '/admin/rbac/roles',
  requireSession,
  requireProfile,
  requirePermission('rbac:manage'),
  account.adminCreateRbacRole,
);
router.patch(
  '/admin/rbac/roles/:id',
  requireSession,
  requireProfile,
  requirePermission('rbac:manage'),
  account.adminUpdateRbacRole,
);
router.delete(
  '/admin/rbac/roles/:id',
  requireSession,
  requireProfile,
  requirePermission('rbac:manage'),
  account.adminDeleteRbacRole,
);
router.get(
  '/admin/users',
  requireSession,
  requireProfile,
  requirePermission('users:read'),
  account.adminListUsers,
);
router.post(
  '/admin/users',
  requireSession,
  requireProfile,
  requirePermission('users:create'),
  account.adminCreateUser,
);
router.get(
  '/admin/users/:id',
  requireSession,
  requireProfile,
  requirePermission('users:read'),
  account.adminGetUser,
);
router.patch(
  '/admin/users/:id',
  requireSession,
  requireProfile,
  requirePermission('users:update'),
  account.adminUpdateUser,
);
router.delete(
  '/admin/users/:id',
  requireSession,
  requireProfile,
  requirePermission('users:delete'),
  account.adminDeleteUser,
);

export default router;
