import { RbacRole, User, transaction, tx } from '../database/index.js';
import {
  LOCKED_SUPER_ADMIN_PERMISSIONS,
  PERMISSIONS,
  getRoleLevel,
  listRoleDefinitions,
  resolveAdminRole,
  setRoleDefinitions,
} from '../config/rbac.js';
import { ApiError } from '../utils/api-error.js';

const VALID_PERMISSIONS = new Set(PERMISSIONS);

function parsePermissions(value) {
  let raw = value;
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

function mergeSuperAdminLocked(id, permissions) {
  if (id !== 'super_admin') return permissions;
  const set = new Set(permissions);
  for (const perm of LOCKED_SUPER_ADMIN_PERMISSIONS) {
    set.add(perm);
  }
  return Array.from(set);
}

export async function refreshRbacCache() {
  const rows = await RbacRole.findAll({ ...tx(), raw: true });
  setRoleDefinitions(rows);
  return listRoleDefinitions();
}

async function computeRoleUserCounts() {
  const users = await User.findAll({
    attributes: ['email', 'adminRole'],
    ...tx(),
    raw: true,
  });
  const counts = {};
  for (const user of users) {
    const resolved = resolveAdminRole(user.adminRole, user.email);
    counts[resolved] = (counts[resolved] ?? 0) + 1;
  }
  return counts;
}

export async function listAdminRbacRoles() {
  const [defs, counts] = await Promise.all([
    refreshRbacCache(),
    computeRoleUserCounts(),
  ]);
  return defs.map(def => ({
    ...def,
    userCount: counts[def.id] ?? 0,
  }));
}

export async function createRbacRole(input, actor) {
  return transaction(async () => {
    const id = input.id.trim().toLowerCase();
    const existing = await RbacRole.findByPk(id, { ...tx(), raw: true });
    if (existing) {
      const error = new ApiError(409, 'ID peran RBAC ini sudah digunakan.');
      error.field = 'id';
      throw error;
    }

    const actorIsSuperAdmin = actor.adminRole === 'super_admin';
    const actorLevel = getRoleLevel(actor.adminRole);
    const permissions = parsePermissions(input.permissions);

    if (!actorIsSuperAdmin) {
      if (input.level >= actorLevel) {
        const error = new ApiError(
          403,
          'Level peran baru harus lebih rendah dari level peran Anda.',
        );
        error.field = 'level';
        throw error;
      }
      const actorPerms = new Set(actor.permissions ?? []);
      const forbidden = permissions.find(p => !actorPerms.has(p));
      if (forbidden) {
        throw new ApiError(
          403,
          'Anda tidak dapat memberikan izin yang tidak Anda miliki.',
        );
      }
    }

    const nowIso = new Date().toISOString();
    await RbacRole.create(
      {
        id,
        label: input.label,
        description: input.description ?? '',
        level: input.level,
        permissions,
        isSystem: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      tx(),
    );

    const defs = await refreshRbacCache();
    const created = defs.find(def => def.id === id);
    return { ...created, userCount: 0 };
  });
}

export async function updateRbacRole(id, patch, actor) {
  return transaction(async () => {
    const existing = await RbacRole.findByPk(id, { ...tx(), raw: true });
    if (!existing) {
      throw new ApiError(404, 'Peran RBAC tidak ditemukan.');
    }

    const actorIsSuperAdmin = actor.adminRole === 'super_admin';
    const actorLevel = getRoleLevel(actor.adminRole);

    if (!actorIsSuperAdmin) {
      if (Number(existing.level) >= actorLevel) {
        throw new ApiError(
          403,
          'Anda tidak dapat mengubah peran dengan level yang setara atau lebih tinggi.',
        );
      }
      if (patch.level !== undefined && patch.level >= actorLevel) {
        const error = new ApiError(
          403,
          'Level peran harus lebih rendah dari level peran Anda.',
        );
        error.field = 'level';
        throw error;
      }
      if (patch.permissions !== undefined) {
        const actorPerms = new Set(actor.permissions ?? []);
        const nextPerms = parsePermissions(patch.permissions);
        const forbidden = nextPerms.find(p => !actorPerms.has(p));
        if (forbidden) {
          throw new ApiError(
            403,
            'Anda tidak dapat memberikan izin yang tidak Anda miliki.',
          );
        }
      }
    }

    const updates = { updatedAt: new Date().toISOString() };
    if (patch.label !== undefined) updates.label = patch.label;
    if (patch.description !== undefined) updates.description = patch.description;
    if (patch.level !== undefined) {
      updates.level = id === 'super_admin' ? Math.max(4, patch.level) : patch.level;
    }
    if (patch.permissions !== undefined) {
      updates.permissions = mergeSuperAdminLocked(
        id,
        parsePermissions(patch.permissions),
      );
    }

    await RbacRole.update(updates, { where: { id }, ...tx() });
    const [defs, counts] = await Promise.all([
      refreshRbacCache(),
      computeRoleUserCounts(),
    ]);
    const updated = defs.find(def => def.id === id);
    return {
      ...updated,
      userCount: counts[id] ?? 0,
    };
  });
}

export async function deleteRbacRole(id, actor) {
  return transaction(async () => {
    const existing = await RbacRole.findByPk(id, { ...tx(), raw: true });
    if (!existing) {
      throw new ApiError(404, 'Peran RBAC tidak ditemukan.');
    }
    if (existing.isSystem) {
      throw new ApiError(
        403,
        'Peran bawaan sistem tidak dapat dihapus, namun izinnya tetap dapat diubah.',
      );
    }

    const actorIsSuperAdmin = actor.adminRole === 'super_admin';
    if (
      !actorIsSuperAdmin &&
      Number(existing.level) >= getRoleLevel(actor.adminRole)
    ) {
      throw new ApiError(
        403,
        'Anda tidak dapat menghapus peran dengan level yang setara atau lebih tinggi.',
      );
    }

    const assignedCount = await User.count({
      where: { adminRole: id },
      ...tx(),
    });
    if (assignedCount > 0) {
      throw new ApiError(
        409,
        `Peran ini masih digunakan oleh ${assignedCount} pengguna. Ubah peran pengguna terlebih dahulu sebelum menghapus.`,
      );
    }

    await RbacRole.destroy({ where: { id }, ...tx() });
    await refreshRbacCache();
    return {
      deleted: true,
      id,
      label: existing.label,
    };
  });
}
