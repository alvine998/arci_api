import { accountFromSession } from '../models/session.js';
import { enqueueActivityLog, recordActivityLog } from '../models/activity-log.js';
import { tokenHash } from './access.js';

const SENSITIVE_KEY =
  /pass|token|secret|code|otp|auth|cookie|key|credential/i;
const MAX_DETAILS_KEYS = 12;
const MAX_STRING_LEN = 160;

const SKIP_PATH = /^\/api\/admin\/activity-logs(?:\/|$)/;

const ROUTE_MATCHERS = [
  // Health
  { method: 'GET', pattern: /^\/api\/health$/, action: 'system.health', category: 'other', summary: 'Memeriksa status API' },

  // Auth
  { method: 'POST', pattern: /^\/api\/register$/, action: 'auth.register', category: 'auth', summary: 'Pendaftaran akun baru' },
  { method: 'POST', pattern: /^\/api\/login$/, action: 'auth.login', category: 'auth', summary: 'Permintaan masuk (kredensial)' },
  { method: 'POST', pattern: /^\/api\/logout$/, action: 'auth.logout', category: 'auth', summary: 'Keluar dari sesi' },
  { method: 'GET', pattern: /^\/api\/auth\/options$/, action: 'auth.options', category: 'auth', summary: 'Memuat opsi autentikasi' },
  { method: 'POST', pattern: /^\/api\/auth\/otp\/verify$/, action: 'auth.otp.verify', category: 'auth', summary: 'Verifikasi kode OTP' },
  { method: 'POST', pattern: /^\/api\/auth\/otp\/resend$/, action: 'auth.otp.resend', category: 'auth', summary: 'Kirim ulang kode OTP' },
  { method: 'POST', pattern: /^\/api\/auth\/google\/demo$/, action: 'auth.google.demo', category: 'auth', summary: 'Masuk Google mode demo' },
  { method: 'POST', pattern: /^\/api\/auth\/google\/start$/, action: 'auth.google.start', category: 'auth', summary: 'Memulai autentikasi Google' },
  { method: 'GET', pattern: /^\/api\/auth\/google\/callback$/, action: 'auth.google.callback', category: 'auth', summary: 'Callback autentikasi Google' },
  { method: 'POST', pattern: /^\/api\/auth\/google\/status$/, action: 'auth.google.status', category: 'auth', summary: 'Memeriksa status login Google' },

  // Account
  { method: 'GET', pattern: /^\/api\/account$/, action: 'account.read', category: 'account', summary: 'Memuat profil akun' },
  { method: 'PUT', pattern: /^\/api\/account\/onboarding$/, action: 'account.onboarding', category: 'account', summary: 'Melengkapi profil onboarding' },
  { method: 'PATCH', pattern: /^\/api\/account$/, action: 'account.update', category: 'account', summary: 'Memperbarui profil akun' },
  { method: 'GET', pattern: /^\/api\/activity$/, action: 'account.activity', category: 'account', summary: 'Melihat riwayat aktivitas & poin' },
  { method: 'GET', pattern: /^\/api\/admin\/rbac$/, action: 'rbac.read', category: 'account', summary: 'Melihat definisi peran RBAC' },
  { method: 'POST', pattern: /^\/api\/admin\/rbac\/roles$/, action: 'rbac.create', category: 'account', summary: 'Menambahkan peran RBAC baru', resourceType: 'rbac_role' },
  { method: 'PATCH', pattern: /^\/api\/admin\/rbac\/roles\/([^/]+)$/, action: 'rbac.update', category: 'account', summary: 'Memperbarui izin peran RBAC', resourceType: 'rbac_role' },
  { method: 'DELETE', pattern: /^\/api\/admin\/rbac\/roles\/([^/]+)$/, action: 'rbac.delete', category: 'account', summary: 'Menghapus peran RBAC kustom', resourceType: 'rbac_role' },
  { method: 'GET', pattern: /^\/api\/admin\/users$/, action: 'user.admin_list', category: 'account', summary: 'Melihat daftar pengguna' },
  { method: 'GET', pattern: /^\/api\/admin\/users\/([^/]+)$/, action: 'user.admin_read', category: 'account', summary: 'Melihat detail pengguna', resourceType: 'user' },
  { method: 'POST', pattern: /^\/api\/admin\/users$/, action: 'user.create', category: 'account', summary: 'Menambahkan pengguna baru', resourceType: 'user' },
  { method: 'PATCH', pattern: /^\/api\/admin\/users\/([^/]+)$/, action: 'user.update', category: 'account', summary: 'Memperbarui data pengguna', resourceType: 'user' },
  { method: 'DELETE', pattern: /^\/api\/admin\/users\/([^/]+)$/, action: 'user.delete', category: 'account', summary: 'Menghapus akun pengguna', resourceType: 'user' },

  // Applications
  { method: 'GET', pattern: /^\/api\/surveyor\/application$/, action: 'application.read_mine', category: 'application', summary: 'Melihat status pengajuan pembuat survei' },
  { method: 'POST', pattern: /^\/api\/surveyor\/application$/, action: 'application.submit', category: 'application', summary: 'Mengirim pengajuan pembuat survei' },
  { method: 'GET', pattern: /^\/api\/review\/applications$/, action: 'application.list_review', category: 'application', summary: 'Melihat daftar pengajuan pembuat survei' },
  { method: 'PATCH', pattern: /^\/api\/review\/applications\/([^/]+)$/, action: 'application.review', category: 'application', summary: 'Meninjau pengajuan pembuat survei', resourceType: 'application' },

  // Surveys & Studio
  { method: 'GET', pattern: /^\/api\/surveys$/, action: 'survey.catalog', category: 'survey', summary: 'Melihat katalog survei publik' },
  { method: 'POST', pattern: /^\/api\/surveys\/([^/]+)\/responses$/, action: 'survey.respond', category: 'survey', summary: 'Mengirim jawaban survei', resourceType: 'survey' },
  { method: 'GET', pattern: /^\/api\/studio$/, action: 'studio.list', category: 'studio', summary: 'Melihat daftar survei Studio' },
  { method: 'POST', pattern: /^\/api\/studio$/, action: 'studio.publish', category: 'studio', summary: 'Menerbitkan survei baru', resourceType: 'survey' },
  { method: 'GET', pattern: /^\/api\/studio\/([^/]+)$/, action: 'studio.results', category: 'studio', summary: 'Melihat hasil survei Studio', resourceType: 'survey' },
  { method: 'PATCH', pattern: /^\/api\/studio\/([^/]+)$/, action: 'studio.toggle', category: 'studio', summary: 'Mengubah status aktif survei', resourceType: 'survey' },

  // Rewards & Redemptions (Public / User)
  { method: 'GET', pattern: /^\/api\/rewards$/, action: 'reward.catalog', category: 'reward', summary: 'Melihat katalog hadiah publik' },
  { method: 'GET', pattern: /^\/api\/reward-rules$/, action: 'reward.rules_public', category: 'reward', summary: 'Melihat aturan hadiah publik' },
  { method: 'GET', pattern: /^\/api\/rewards\/redemptions$/, action: 'redemption.list_mine', category: 'redemption', summary: 'Melihat riwayat penukaran hadiah' },
  { method: 'POST', pattern: /^\/api\/rewards\/([^/]+)\/redeem$/, action: 'redemption.create', category: 'redemption', summary: 'Menukar poin dengan hadiah', resourceType: 'reward' },

  // Rewards & Redemptions (Admin)
  { method: 'GET', pattern: /^\/api\/admin\/rewards$/, action: 'reward.admin_list', category: 'reward', summary: 'Melihat daftar hadiah admin' },
  { method: 'POST', pattern: /^\/api\/admin\/rewards$/, action: 'reward.create', category: 'reward', summary: 'Menambahkan hadiah baru', resourceType: 'reward' },
  { method: 'PATCH', pattern: /^\/api\/admin\/rewards\/([^/]+)$/, action: 'reward.update', category: 'reward', summary: 'Memperbarui hadiah', resourceType: 'reward' },
  { method: 'DELETE', pattern: /^\/api\/admin\/rewards\/([^/]+)$/, action: 'reward.delete', category: 'reward', summary: 'Menghapus hadiah', resourceType: 'reward' },
  { method: 'GET', pattern: /^\/api\/admin\/reward-rules$/, action: 'reward_rule.admin_list', category: 'reward', summary: 'Melihat daftar aturan hadiah admin' },
  { method: 'POST', pattern: /^\/api\/admin\/reward-rules$/, action: 'reward_rule.create', category: 'reward', summary: 'Menambahkan aturan hadiah', resourceType: 'reward_rule' },
  { method: 'PATCH', pattern: /^\/api\/admin\/reward-rules\/([^/]+)$/, action: 'reward_rule.update', category: 'reward', summary: 'Memperbarui aturan hadiah', resourceType: 'reward_rule' },
  { method: 'DELETE', pattern: /^\/api\/admin\/reward-rules\/([^/]+)$/, action: 'reward_rule.delete', category: 'reward', summary: 'Menghapus aturan hadiah', resourceType: 'reward_rule' },
  { method: 'GET', pattern: /^\/api\/admin\/redemptions$/, action: 'redemption.admin_list', category: 'redemption', summary: 'Melihat antrean penukaran hadiah' },
  { method: 'PATCH', pattern: /^\/api\/admin\/redemptions\/([^/]+)$/, action: 'redemption.review', category: 'redemption', summary: 'Memproses penukaran hadiah', resourceType: 'redemption' },

  // Uploads
  { method: 'POST', pattern: /^\/api\/uploads$/, action: 'upload.create', category: 'upload', summary: 'Mengunggah berkas media', resourceType: 'upload' },
];

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function matchRoute(method, path) {
  for (const matcher of ROUTE_MATCHERS) {
    if (matcher.method !== method) continue;
    const match = matcher.pattern.exec(path);
    if (match) {
      return {
        action: matcher.action,
        category: matcher.category,
        summary: matcher.summary,
        resourceType: matcher.resourceType ?? '',
        resourceId: match[1] ? safeDecode(match[1]).slice(0, 120) : '',
      };
    }
  }
  return {
    action: 'api.request',
    category: 'other',
    summary: `${method} ${path}`,
    resourceType: '',
    resourceId: '',
  };
}

function sanitizeValue(value, keyName = '', depth = 0) {
  if (keyName && SENSITIVE_KEY.test(keyName)) return undefined;
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'boolean' || typeof value === 'number') {
    return Number.isFinite(value) || typeof value === 'boolean'
      ? value
      : undefined;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    return trimmed.length > MAX_STRING_LEN
      ? `${trimmed.slice(0, MAX_STRING_LEN)}...`
      : trimmed;
  }
  if (Array.isArray(value)) {
    return `${value.length} item`;
  }
  if (typeof value === 'object' && depth < 1) {
    const nested = {};
    let count = 0;
    for (const [k, v] of Object.entries(value)) {
      if (count >= 6) break;
      const sanitized = sanitizeValue(v, k, depth + 1);
      if (sanitized !== undefined) {
        nested[k] = sanitized;
        count += 1;
      }
    }
    return count > 0 ? nested : undefined;
  }
  return undefined;
}

function buildDetails({ method, body, meta, errorMessage, statusCode }) {
  const details = {};
  let count = 0;

  const merge = source => {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return;
    for (const [key, value] of Object.entries(source)) {
      if (count >= MAX_DETAILS_KEYS && !(key in details)) break;
      if (SENSITIVE_KEY.test(key)) continue;
      const sanitized = sanitizeValue(value, key, 0);
      if (sanitized !== undefined) {
        if (!(key in details)) count += 1;
        details[key] = sanitized;
      }
    }
  };

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    merge(body);
  }
  merge(meta);

  if (statusCode >= 400 && typeof errorMessage === 'string' && errorMessage.trim()) {
    details.error = errorMessage.trim().slice(0, MAX_STRING_LEN);
  }

  return Object.keys(details).length > 0 ? details : null;
}

export function trackActivity(req, res, next) {
  if (req.method === 'OPTIONS') return next();
  const rawPath = (req.originalUrl || req.url || '').split('?')[0];
  const path = rawPath.slice(0, 255);
  if (SKIP_PATH.test(path)) return next();

  const startedAt = process.hrtime.bigint();
  const bearerHash = tokenHash(req);
  const originalJson = res.json.bind(res);

  res.json = body => {
    if (
      res.statusCode >= 400 &&
      body &&
      typeof body === 'object' &&
      typeof body.error === 'string'
    ) {
      res.locals.activityError = body.error;
    }
    return originalJson(body);
  };

  res.on('finish', () => {
    const durationMs = Math.max(
      0,
      Math.round(Number(process.hrtime.bigint() - startedAt) / 1e6),
    );
    const method = (req.method || 'GET').toUpperCase();
    const statusCode = res.statusCode || 200;
    const outcome =
      statusCode >= 500
        ? 'server_error'
        : statusCode >= 400
          ? 'client_error'
          : 'success';
    const route = matchRoute(method, path);
    const meta = res.locals.activityMeta;
    const resourceId =
      route.resourceId ||
      (meta?.surveyId
        ? String(meta.surveyId)
        : meta?.rewardId
          ? String(meta.rewardId)
          : meta?.ruleId
            ? String(meta.ruleId)
            : meta?.redemptionId
              ? String(meta.redemptionId)
              : meta?.targetUserId
                ? String(meta.targetUserId)
                : meta?.key
                  ? String(meta.key)
                  : '');
    const details = buildDetails({
      method,
      body: req.body,
      meta,
      errorMessage: res.locals.activityError,
      statusCode,
    });
    const ipAddress = (req.ip || '').replace(/^::ffff:/, '').slice(0, 64);
    const userAgent = (req.get('user-agent') || '').slice(0, 300);
    const capturedAccount = req.account ?? res.locals.activityActor ?? null;

    enqueueActivityLog(async () => {
      const actor =
        capturedAccount ??
        (bearerHash ? await accountFromSession(bearerHash) : null);
      const actorType = actor
        ? actor.canReview
          ? 'admin'
          : 'user'
        : 'anonymous';
      await recordActivityLog({
        actorId: actor?.id ?? null,
        actorName: actor?.name ?? '',
        actorEmail: actor?.email ?? '',
        actorRole: actor?.role ?? 'anonymous',
        actorType,
        method,
        path,
        action: route.action,
        category: route.category,
        summary: route.summary,
        resourceType: route.resourceType,
        resourceId,
        statusCode,
        outcome,
        durationMs,
        ipAddress,
        userAgent,
        details,
      });
    });
  });

  next();
}
