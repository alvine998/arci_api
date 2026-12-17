import { Router } from 'express';
import { authLimit } from '../middleware/rate-limit.js';
import * as auth from '../controllers/auth.js';

const router = Router();

router.post('/register', authLimit, auth.register);
router.post('/login', authLimit, auth.login);
router.post('/logout', auth.logout);
router.get('/auth/options', auth.options);
router.post('/auth/otp/verify', authLimit, auth.verify);
router.post('/auth/otp/resend', authLimit, auth.resend);
router.post('/auth/google/demo', authLimit, auth.demo);
router.post('/auth/google/start', authLimit, auth.start);
router.get('/auth/google/callback', auth.callback);
router.post('/auth/google/status', auth.status);

export default router;
