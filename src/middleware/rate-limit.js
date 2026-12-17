import { rateLimit } from 'express-rate-limit';
import { limits } from '../config/index.js';

function perMinute(identifier, limit, keyGenerator) {
  return rateLimit({
    identifier,
    windowMs: 60_000,
    limit,
    ...(keyGenerator && { keyGenerator }),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      const seconds = Number(res.get('Retry-After'));
      res.status(429).json({
        error: `Terlalu banyak permintaan. Coba lagi dalam ${seconds} detik.`,
        retryAfter: seconds,
      });
    },
  });
}

export const apiLimit = perMinute('api', limits.api);
export const authLimit = perMinute('auth', limits.auth);
const writeLimit = perMinute('writes', limits.writes, req => req.account.id);

// Use the verified account, so signing in on another device shares the limit.
export function limitAccountWrites(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  return writeLimit(req, res, next);
}
