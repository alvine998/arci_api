import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as auth from '../controllers/auth.js';

const router = Router();
const limit = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Terlalu banyak permintaan. Coba lagi dalam satu menit.' },
});

router.post('/register', limit, auth.register);
router.post('/login', limit, auth.login);
router.post('/logout', auth.logout);
router.get('/auth/options', auth.options);
router.post('/auth/otp/verify', limit, auth.verify);
router.post('/auth/otp/resend', limit, auth.resend);
router.post('/auth/google/demo', limit, auth.demo);
router.post('/auth/google/start', limit, auth.start);
router.get('/auth/google/callback', auth.callback);
router.post('/auth/google/status', auth.status);

export default router;
