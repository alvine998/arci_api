import { canReview } from './index.js';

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

export const LOCKED_SUPER_ADMIN_PERMISSIONS = ['users:read', 'rbac:manage'];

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

export const DEFAULT_ROLE_DEFINITIONS = [
  {
    id: 'none',
    level: 0,
    label: 'Pengguna Standar',
    description:
      'Responden atau pembuat survei tanpa akses ke panel administrasi.',
    permissions: [],
    isSystem: true,
  },
  {
    id: 'viewer',
    level: 1,
    label: 'Pengamat Admin',
    description:
      'Akses baca saja untuk direktori pengguna, pengajuan, hadiah, dan log aktivitas.',
    permissions: VIEWER_PERMISSIONS,
    isSystem: true,
  },
  {
    id: 'reviewer',
    level: 2,
    label: 'Peninjau',
    description:
      'Dapat meninjau pengajuan pembuat survei, mengelola hadiah & aturan, serta memproses penukaran.',
    permissions: REVIEWER_PERMISSIONS,
    isSystem: true,
  },
  {
    id: 'admin',
    level: 3,
    label: 'Admin',
    description:
      'Dapat menambah, mengubah, menonaktifkan, dan menghapus pengguna di bawah level Admin.',
    permissions: ADMIN_PERMISSIONS,
    isSystem: true,
  },
  {
    id: 'super_admin',
    level: 4,
    label: 'Super Admin',
    description:
      'Akses penuh termasuk mengelola penetapan peran RBAC dan seluruh akun admin.',
    permissions: SUPER_ADMIN_PERMISSIONS,
    isSystem: true,
  },
];

const VALID_PERMISSIONS = new Set(PERMISSIONS);

function sanitizePermissions(permissions) {
  let raw = permissions;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const unique = new Set();
  for (const perm of raw) {
    if (typeof perm === 'string' && VALID_PERMISSIONS.has(perm)) {
      unique.add(perm);
    }
  }
  return Array.from(unique);
}

let roleMap = new Map();

export function setRoleDefinitions(rows) {
  const next = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id.trim()) continue;
    const id = row.id.trim();
    const perms = sanitizePermissions(row.permissions);
    if (id === 'super_admin') {
      for (const required of LOCKED_SUPER_ADMIN_PERMISSIONS) {
        if (!perms.includes(required)) perms.push(required);
      }
    }
    next.set(id, {
      id,
      level: Number.isFinite(Number(row.level)) ? Math.trunc(Number(row.level)) : 0,
      label: typeof row.label === 'string' ? row.label : id,
      description: typeof row.description === 'string' ? row.description : '',
      permissions: perms,
      isSystem: Boolean(row.isSystem),
      createdAt: row.createdAt ?? null,
      updatedAt: row.updatedAt ?? null,
    });
  }
  roleMap = next;
}

setRoleDefinitions(DEFAULT_ROLE_DEFINITIONS);

export function listRoleDefinitions() {
  return Array.from(roleMap.values())
    .sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))
    .map(def => ({ ...def, permissions: [...def.permissions] }));
}

export function getRoleDefinition(id) {
  const def = roleMap.get(id);
  if (!def) return undefined;
  return { ...def, permissions: [...def.permissions] };
}

export function isKnownAdminRole(id) {
  return typeof id === 'string' && roleMap.has(id);
}

export function normalizeAdminRole(role) {
  return isKnownAdminRole(role) ? role : 'none';
}

export function resolveAdminRole(dbAdminRole, email) {
  if (email && canReview(String(email).toLowerCase())) {
    return 'super_admin';
  }
  return normalizeAdminRole(dbAdminRole);
}

export function permissionsForRole(adminRole) {
  const normalized = normalizeAdminRole(adminRole);
  const def = roleMap.get(normalized);
  return def ? [...def.permissions] : [];
}

export function hasPermission(adminRole, permission) {
  const normalized = normalizeAdminRole(adminRole);
  const def = roleMap.get(normalized);
  return Boolean(def?.permissions.includes(permission));
}

export function getRoleLevel(adminRole) {
  const normalized = normalizeAdminRole(adminRole);
  return roleMap.get(normalized)?.level ?? 0;
}

export function canManageTarget(actorRole, targetRole) {
  const actor = normalizeAdminRole(actorRole);
  const target = normalizeAdminRole(targetRole);
  if (actor === 'super_admin') return true;
  return getRoleLevel(actor) > getRoleLevel(target);
}
