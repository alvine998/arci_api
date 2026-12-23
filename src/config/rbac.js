import { canReview } from './index.js';

export const ADMIN_ROLES = [
  'none',
  'viewer',
  'reviewer',
  'admin',
  'super_admin',
];

export const USER_STATUSES = ['active', 'suspended'];

export const PERMISSIONS = [
  'users:read',
  'users:create',
  'users:update',
  'users:delete',
  'rbac:manage',
  'applications:read',
  'applications:review',
  'rewards:read',
  'rewards:manage',
  'redemptions:review',
  'logs:read',
];

export const ROLE_LEVELS = {
  none: 0,
  viewer: 1,
  reviewer: 2,
  admin: 3,
  super_admin: 4,
};

const VIEWER_PERMISSIONS = [
  'users:read',
  'applications:read',
  'rewards:read',
  'logs:read',
];

const REVIEWER_PERMISSIONS = [
  ...VIEWER_PERMISSIONS,
  'applications:review',
  'rewards:manage',
  'redemptions:review',
];

const ADMIN_PERMISSIONS = [
  ...REVIEWER_PERMISSIONS,
  'users:create',
  'users:update',
  'users:delete',
];

const SUPER_ADMIN_PERMISSIONS = [...ADMIN_PERMISSIONS, 'rbac:manage'];

export const ROLE_DEFINITIONS = [
  {
    id: 'none',
    level: 0,
    label: 'Pengguna Standar',
    description:
      'Responden atau pembuat survei tanpa akses ke panel administrasi.',
    permissions: [],
  },
  {
    id: 'viewer',
    level: 1,
    label: 'Pengamat Admin',
    description:
      'Akses baca saja untuk direktori pengguna, pengajuan, hadiah, dan log aktivitas.',
    permissions: VIEWER_PERMISSIONS,
  },
  {
    id: 'reviewer',
    level: 2,
    label: 'Peninjau',
    description:
      'Dapat meninjau pengajuan pembuat survei, mengelola hadiah & aturan, serta memproses penukaran.',
    permissions: REVIEWER_PERMISSIONS,
  },
  {
    id: 'admin',
    level: 3,
    label: 'Admin',
    description:
      'Dapat menambah, mengubah, menonaktifkan, dan menghapus pengguna di bawah level Admin.',
    permissions: ADMIN_PERMISSIONS,
  },
  {
    id: 'super_admin',
    level: 4,
    label: 'Super Admin',
    description:
      'Akses penuh termasuk mengelola penetapan peran RBAC dan seluruh akun admin.',
    permissions: SUPER_ADMIN_PERMISSIONS,
  },
];

const ROLE_PERMISSION_MAP = new Map(
  ROLE_DEFINITIONS.map(def => [def.id, new Set(def.permissions)]),
);

export function normalizeAdminRole(role) {
  return ADMIN_ROLES.includes(role) ? role : 'none';
}

export function resolveAdminRole(dbAdminRole, email) {
  if (email && canReview(String(email).toLowerCase())) {
    return 'super_admin';
  }
  return normalizeAdminRole(dbAdminRole);
}

export function permissionsForRole(adminRole) {
  const normalized = normalizeAdminRole(adminRole);
  return Array.from(ROLE_PERMISSION_MAP.get(normalized) ?? []);
}

export function hasPermission(adminRole, permission) {
  const normalized = normalizeAdminRole(adminRole);
  return Boolean(ROLE_PERMISSION_MAP.get(normalized)?.has(permission));
}

export function canManageTarget(actorRole, targetRole) {
  const actor = normalizeAdminRole(actorRole);
  const target = normalizeAdminRole(targetRole);
  if (actor === 'super_admin') return true;
  return ROLE_LEVELS[actor] > ROLE_LEVELS[target];
}
