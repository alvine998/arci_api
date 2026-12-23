import {
  completeProfile,
  createAdminUser as createUserRecord,
  deleteAdminUser as deleteUserRecord,
  getAdminUserById,
  listAdminUsers,
  updateAdminUser as updateUserRecord,
  updateProfile,
} from '../models/user.js';
import { activityFor } from '../models/response.js';
import {
  createRbacRole,
  deleteRbacRole,
  listAdminRbacRoles,
  updateRbacRole,
} from '../models/rbac.js';
import { PERMISSIONS } from '../config/rbac.js';
import { ApiError } from '../utils/api-error.js';
import {
  adminCreateRbacRoleSchema,
  adminCreateUserSchema,
  adminUpdateRbacRoleSchema,
  adminUpdateUserSchema,
  adminUsersQuery,
  onboarding,
  profile,
} from '../validators/account.js';

export function account(req, res) {
  res.json(req.account);
}

export async function onboard(req, res) {
  res.json(await completeProfile(req.account.id, onboarding.parse(req.body)));
}

export async function update(req, res) {
  res.json(await updateProfile(req.account.id, profile.parse(req.body)));
}

export async function activity(req, res) {
  res.json(await activityFor(req.account.id));
}

export async function adminRbacInfo(req, res) {
  res.json({
    roles: await listAdminRbacRoles(),
    permissions: PERMISSIONS,
  });
}

export async function adminCreateRbacRole(req, res) {
  const input = adminCreateRbacRoleSchema.parse(req.body);
  const created = await createRbacRole(input, req.account);
  res.locals.activityMeta = {
    roleId: created.id,
    label: created.label,
    level: created.level,
    permissionsCount: created.permissions.length,
  };
  res.status(201).json(created);
}

export async function adminUpdateRbacRole(req, res) {
  const patch = adminUpdateRbacRoleSchema.parse(req.body);
  const updated = await updateRbacRole(req.params.id, patch, req.account);
  res.locals.activityMeta = {
    roleId: updated.id,
    label: updated.label,
    level: updated.level,
    permissionsCount: updated.permissions.length,
  };
  res.json(updated);
}

export async function adminDeleteRbacRole(req, res) {
  const deleted = await deleteRbacRole(req.params.id, req.account);
  res.locals.activityMeta = {
    roleId: deleted.id,
    label: deleted.label,
  };
  res.json(deleted);
}

export async function adminListUsers(req, res) {
  const filters = adminUsersQuery.parse(req.query);
  res.json(await listAdminUsers(filters));
}

export async function adminGetUser(req, res) {
  const user = await getAdminUserById(req.params.id);
  if (!user) throw new ApiError(404, 'Pengguna tidak ditemukan.');
  res.json(user);
}

export async function adminCreateUser(req, res) {
  const input = adminCreateUserSchema.parse(req.body);
  const created = await createUserRecord(input, req.account);
  res.locals.activityMeta = {
    targetUserId: created.id,
    email: created.email,
    role: created.role,
    adminRole: created.adminRole,
    status: created.status,
  };
  res.status(201).json(created);
}

export async function adminUpdateUser(req, res) {
  const patch = adminUpdateUserSchema.parse(req.body);
  const updated = await updateUserRecord(req.params.id, patch, req.account);
  res.locals.activityMeta = {
    targetUserId: updated.id,
    email: updated.email,
    role: updated.role,
    adminRole: updated.adminRole,
    status: updated.status,
    passwordChanged: Boolean(patch.password),
  };
  res.json(updated);
}

export async function adminDeleteUser(req, res) {
  const deleted = await deleteUserRecord(req.params.id, req.account);
  res.locals.activityMeta = {
    targetUserId: deleted.id,
    email: deleted.email,
    name: deleted.name,
  };
  res.json(deleted);
}
