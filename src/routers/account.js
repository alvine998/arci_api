import { Router } from 'express';
import * as account from '../controllers/account.js';
import { requireSession, requireProfile } from '../middleware/access.js';

const router = Router();
router.get('/account', requireSession, account.account);
router.put('/account/onboarding', requireSession, account.onboard);
router.patch('/account', requireSession, requireProfile, account.update);
router.get('/activity', requireSession, requireProfile, account.activity);

export default router;
