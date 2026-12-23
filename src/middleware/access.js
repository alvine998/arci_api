import { limitAccountWrites } from './rate-limit.js';
import { hasPermission } from '../config/rbac.js';
import { accountFromSession } from '../models/session.js';
import { digest } from '../utils/crypto.js';
import { ApiError } from '../utils/api-error.js';

export function tokenHash(req) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(
    req.get('Authorization') ?? '',
  )?.[1];
  return token && digest(token);
}

export async function requireSession(req, res, next) {
  const hash = tokenHash(req);
  const account = hash && (await accountFromSession(hash));
  if (!account) throw new ApiError(401, 'Masuk untuk melanjutkan.');
  if (account.status === 'suspended') {
    throw new ApiError(403, 'Akun Anda sedang dinonaktifkan oleh admin.');
  }
  req.account = account;
  return limitAccountWrites(req, res, next);
}

export function requireProfile(req, res, next) {
  if (!req.account.profileComplete) {
    throw new ApiError(
      403,
      'Lengkapi profil dan persetujuan untuk melanjutkan.',
    );
  }
  next();
}

export function requireSurveyor(req, res, next) {
  if (req.account.role === 'respondent') {
    throw new ApiError(
      403,
      'Akses pembuat survei memerlukan pengajuan yang telah disetujui.',
    );
  }
  next();
}

export function requireReviewer(req, res, next) {
  if (!req.account.canReview) {
    throw new ApiError(403, 'Halaman ini hanya untuk peninjau.');
  }
  next();
}

export function requirePermission(permission) {
  return (req, res, next) => {
    if (!hasPermission(req.account.adminRole, permission)) {
      throw new ApiError(
        403,
        'Anda tidak memiliki izin untuk mengakses tindakan ini.',
      );
    }
    next();
  };
}
