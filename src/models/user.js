import { randomUUID } from 'node:crypto';
import { col, fn, literal, Op } from 'sequelize';
import {
  ActivityLog,
  Application,
  isUniqueError,
  Response,
  RewardRedemption,
  Session,
  Survey,
  transaction,
  tx,
  User,
} from '../database/index.js';
import { canReview } from '../config/index.js';
import { POLICY_VERSION } from '../config/policies.js';
import {
  canManageTarget,
  hasPermission,
  listRoleDefinitions,
  normalizeAdminRole,
  permissionsForRole,
  resolveAdminRole,
} from '../config/rbac.js';
import { ApiError } from '../utils/api-error.js';
import { hashPassword } from '../utils/crypto.js';
import { flushActivityLogs } from './activity-log.js';

function isProfileComplete(row) {
  return Boolean(
    row.phone &&
      row.gender &&
      row.consentedAt &&
      row.privacyVersion === POLICY_VERSION &&
      row.termsVersion === POLICY_VERSION,
  );
}

function escapeLike(input) {
  return input.replace(/[\\%_]/g, '\\$&');
}

function latestIso(...values) {
  let latest = null;
  let latestMs = -Infinity;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestMs) {
      latestMs = ms;
      latest = value;
    }
  }
  return latest;
}

function compareDescNullable(a, b) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return b.localeCompare(a);
}

export async function findUserByEmail(email) {
  const row = await User.findOne({
    where: { email: email.toLowerCase() },
    attributes: ['id', 'email', 'password', 'googleSubject', 'status'],
    ...tx(),
    raw: true,
  });
  return row ?? undefined;
}

export async function findUserByGoogleSubject(subject) {
  const row = await User.findOne({
    where: { googleSubject: subject },
    attributes: ['id', 'email', 'status'],
    ...tx(),
    raw: true,
  });
  return row ?? undefined;
}

export async function addUser({
  id = randomUUID(),
  name,
  email,
  password = null,
  googleSubject = null,
  role = 'respondent',
  adminRole = 'none',
  status = 'active',
  company = '',
  city = '',
  phone = '',
  gender = '',
  privacyVersion = '',
  termsVersion = '',
  consentedAt = null,
}) {
  try {
    const created = await User.create(
      {
        id,
        name,
        email: email.toLowerCase(),
        password,
        googleSubject,
        role,
        adminRole: normalizeAdminRole(adminRole),
        status: status === 'suspended' ? 'suspended' : 'active',
        company,
        city,
        phone,
        gender,
        privacyVersion,
        termsVersion,
        consentedAt,
      },
      tx(),
    );
    return { id: created.id };
  } catch (error) {
    if (isUniqueError(error)) return undefined;
    throw error;
  }
}

export async function getAccount(id) {
  const row = await User.findByPk(id, { ...tx(), raw: true });
  if (!row) return;
  const adminRole = resolveAdminRole(row.adminRole, row.email);
  const permissions = permissionsForRole(adminRole);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    adminRole,
    permissions,
    status: row.status === 'suspended' ? 'suspended' : 'active',
    company: row.company,
    city: row.city,
    phone: row.phone,
    gender: row.gender,
    profileComplete: isProfileComplete(row),
    canReview: permissions.length > 0,
  };
}

export async function completeProfile(id, { name, phone, gender }) {
  await User.update(
    {
      name,
      phone,
      gender,
      privacyVersion: POLICY_VERSION,
      termsVersion: POLICY_VERSION,
      consentedAt: new Date().toISOString(),
    },
    { where: { id }, ...tx() },
  );
  return getAccount(id);
}

export async function updateProfile(id, { name, city }) {
  await User.update({ name, city }, { where: { id }, ...tx() });
  return getAccount(id);
}

export async function linkGoogle(id, subject) {
  try {
    const user = await User.findOne({
      where: { id },
      attributes: ['googleSubject'],
      ...tx(),
      raw: true,
    });
    if (!user) return false;
    if (user.googleSubject === subject) return true;
    if (user.googleSubject !== null) return false;
    const [affected] = await User.update(
      { googleSubject: subject },
      { where: { id, googleSubject: null }, ...tx() },
    );
    return affected === 1;
  } catch (error) {
    if (isUniqueError(error)) return false;
    throw error;
  }
}

const ADMIN_USER_ATTRIBUTES = [
  'id',
  'name',
  'email',
  'role',
  'adminRole',
  'status',
  'company',
  'city',
  'phone',
  'gender',
  'privacyVersion',
  'termsVersion',
  'consentedAt',
  [literal('password IS NOT NULL'), 'hasPassword'],
  [literal('googleSubject IS NOT NULL'), 'hasGoogle'],
];

async function enrichUsers(users) {
  if (users.length === 0) return [];
  await flushActivityLogs();

  const userIds = users.map(row => row.id);
  const nowMs = Date.now();

  const [
    applications,
    responseStats,
    surveyStats,
    redemptionStats,
    sessionStats,
    activityStats,
  ] = await Promise.all([
    Application.findAll({
      where: { userId: { [Op.in]: userIds } },
      attributes: ['userId', 'status', 'kind', 'submittedAt'],
      ...tx(),
      raw: true,
    }),
    Response.findAll({
      where: { userId: { [Op.in]: userIds } },
      attributes: [
        'userId',
        [fn('COUNT', col('id')), 'completedSurveys'],
        [fn('COALESCE', fn('SUM', col('points')), 0), 'earnedPoints'],
        [fn('MAX', col('createdAt')), 'lastResponseAt'],
      ],
      group: ['userId'],
      ...tx(),
      raw: true,
    }),
    Survey.findAll({
      where: { ownerId: { [Op.in]: userIds } },
      attributes: [
        'ownerId',
        [fn('COUNT', col('id')), 'createdSurveys'],
        [fn('MAX', col('createdAt')), 'lastSurveyAt'],
      ],
      group: ['ownerId'],
      ...tx(),
      raw: true,
    }),
    RewardRedemption.findAll({
      where: { userId: { [Op.in]: userIds } },
      attributes: [
        'userId',
        [fn('COUNT', col('id')), 'redemptionCount'],
        [
          literal(
            "COALESCE(SUM(CASE WHEN `status` <> 'rejected' THEN `pointsSpent` ELSE 0 END), 0)",
          ),
          'spentPoints',
        ],
        [fn('MAX', col('createdAt')), 'lastRedemptionAt'],
      ],
      group: ['userId'],
      ...tx(),
      raw: true,
    }),
    Session.findAll({
      where: {
        userId: { [Op.in]: userIds },
        expires: { [Op.gt]: nowMs },
      },
      attributes: ['userId', [fn('COUNT', col('tokenHash')), 'activeSessions']],
      group: ['userId'],
      ...tx(),
      raw: true,
    }),
    ActivityLog.findAll({
      where: { actorId: { [Op.in]: userIds } },
      attributes: ['actorId', [fn('MAX', col('createdAt')), 'lastActivityAt']],
      group: ['actorId'],
      ...tx(),
      raw: true,
    }),
  ]);

  const appMap = new Map(applications.map(row => [row.userId, row]));
  const responseMap = new Map(responseStats.map(row => [row.userId, row]));
  const surveyMap = new Map(surveyStats.map(row => [row.ownerId, row]));
  const redemptionMap = new Map(redemptionStats.map(row => [row.userId, row]));
  const sessionMap = new Map(sessionStats.map(row => [row.userId, row]));
  const activityMap = new Map(activityStats.map(row => [row.actorId, row]));

  return users.map(row => {
    const app = appMap.get(row.id);
    const resp = responseMap.get(row.id);
    const surv = surveyMap.get(row.id);
    const red = redemptionMap.get(row.id);
    const sess = sessionMap.get(row.id);
    const act = activityMap.get(row.id);

    const earnedPoints = Number(resp?.earnedPoints ?? 0);
    const spentPoints = Number(red?.spentPoints ?? 0);
    const isSystemAdmin = canReview(row.email);
    const resolvedAdminRole = resolveAdminRole(row.adminRole, row.email);
    const permissions = permissionsForRole(resolvedAdminRole);

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      adminRole: resolvedAdminRole,
      permissions,
      status: row.status === 'suspended' ? 'suspended' : 'active',
      isSystemAdmin,
      company: row.company ?? '',
      city: row.city ?? '',
      phone: row.phone ?? '',
      gender: row.gender ?? '',
      profileComplete: isProfileComplete(row),
      canReview: permissions.length > 0,
      hasPassword: Boolean(Number(row.hasPassword)),
      hasGoogle: Boolean(Number(row.hasGoogle)),
      privacyVersion: row.privacyVersion ?? '',
      termsVersion: row.termsVersion ?? '',
      consentedAt: row.consentedAt ?? null,
      applicationStatus: app?.status ?? null,
      applicationKind: app?.kind ?? null,
      applicationSubmittedAt: app?.submittedAt ?? null,
      completedSurveys: Number(resp?.completedSurveys ?? 0),
      createdSurveys: Number(surv?.createdSurveys ?? 0),
      earnedPoints,
      spentPoints,
      pointsBalance: earnedPoints - spentPoints,
      redemptionCount: Number(red?.redemptionCount ?? 0),
      activeSessions: Number(sess?.activeSessions ?? 0),
      lastActivityAt: latestIso(
        act?.lastActivityAt,
        resp?.lastResponseAt,
        surv?.lastSurveyAt,
        red?.lastRedemptionAt,
      ),
    };
  });
}

export async function listAdminUsers({
  role = 'all',
  adminRole = 'all',
  status = 'all',
  profileStatus = 'all',
  applicationStatus = 'all',
  search = '',
  sortBy = 'recent',
  page = 1,
  pageSize = 25,
} = {}) {
  const safePage = Math.max(1, page);
  const safePageSize = Math.min(100, Math.max(1, pageSize));

  const where = {};
  const trimmed = typeof search === 'string' ? search.trim() : '';
  if (trimmed) {
    const pattern = `%${escapeLike(trimmed)}%`;
    where[Op.or] = [
      { name: { [Op.like]: pattern } },
      { email: { [Op.like]: pattern } },
      { phone: { [Op.like]: pattern } },
      { city: { [Op.like]: pattern } },
      { company: { [Op.like]: pattern } },
      { id: { [Op.like]: pattern } },
    ];
  }

  const users = await User.findAll({
    where,
    attributes: ADMIN_USER_ATTRIBUTES,
    ...tx(),
    raw: true,
  });

  const emptyRbacCounts = () => {
    const counts = {};
    for (const def of listRoleDefinitions()) counts[def.id] = 0;
    return counts;
  };

  if (users.length === 0) {
    return {
      items: [],
      total: 0,
      page: safePage,
      pageSize: safePageSize,
      totalPages: 1,
      summary: {
        totalAll: 0,
        respondentCount: 0,
        individualCount: 0,
        companyCount: 0,
        adminCount: 0,
        suspendedCount: 0,
        profileCompleteCount: 0,
        profileIncompleteCount: 0,
        pendingApplicationCount: 0,
        googleLinkedCount: 0,
        totalPointsBalance: 0,
        rbacCounts: emptyRbacCounts(),
      },
    };
  }

  const enriched = await enrichUsers(users);

  const baseFiltered = enriched.filter(item => {
    if (profileStatus === 'complete' && !item.profileComplete) return false;
    if (profileStatus === 'incomplete' && item.profileComplete) return false;
    if (adminRole !== 'all' && item.adminRole !== adminRole) return false;
    if (status !== 'all' && item.status !== status) return false;
    if (applicationStatus === 'none' && item.applicationStatus !== null) {
      return false;
    }
    if (
      applicationStatus !== 'all' &&
      applicationStatus !== 'none' &&
      item.applicationStatus !== applicationStatus
    ) {
      return false;
    }
    return true;
  });

  const summary = {
    totalAll: baseFiltered.length,
    respondentCount: 0,
    individualCount: 0,
    companyCount: 0,
    adminCount: 0,
    suspendedCount: 0,
    profileCompleteCount: 0,
    profileIncompleteCount: 0,
    pendingApplicationCount: 0,
    googleLinkedCount: 0,
    totalPointsBalance: 0,
    rbacCounts: emptyRbacCounts(),
  };
  for (const item of baseFiltered) {
    if (item.role === 'respondent') summary.respondentCount += 1;
    else if (item.role === 'individual') summary.individualCount += 1;
    else if (item.role === 'company') summary.companyCount += 1;
    if (item.canReview) summary.adminCount += 1;
    if (item.status === 'suspended') summary.suspendedCount += 1;
    if (item.profileComplete) summary.profileCompleteCount += 1;
    else summary.profileIncompleteCount += 1;
    if (item.applicationStatus === 'pending') {
      summary.pendingApplicationCount += 1;
    }
    if (item.hasGoogle) summary.googleLinkedCount += 1;
    summary.totalPointsBalance += item.pointsBalance;
    summary.rbacCounts[item.adminRole] =
      (summary.rbacCounts[item.adminRole] ?? 0) + 1;
  }

  const filtered = baseFiltered.filter(item => {
    if (role === 'all') return true;
    if (role === 'admin') return item.canReview;
    return item.role === role;
  });

  const compareName = (a, b) =>
    a.name.localeCompare(b.name, 'id-ID', { sensitivity: 'base' });

  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return compareName(a, b) || a.email.localeCompare(b.email);
      case 'points':
        return (
          b.pointsBalance - a.pointsBalance ||
          b.earnedPoints - a.earnedPoints ||
          compareName(a, b)
        );
      case 'surveys':
        return (
          b.completedSurveys - a.completedSurveys ||
          b.createdSurveys - a.createdSurveys ||
          compareName(a, b)
        );
      case 'activity':
        return (
          compareDescNullable(a.lastActivityAt, b.lastActivityAt) ||
          compareDescNullable(a.consentedAt, b.consentedAt) ||
          compareName(a, b)
        );
      case 'recent':
      default:
        return (
          compareDescNullable(a.consentedAt, b.consentedAt) ||
          compareDescNullable(a.lastActivityAt, b.lastActivityAt) ||
          compareName(a, b)
        );
    }
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const offset = (safePage - 1) * safePageSize;

  return {
    items: filtered.slice(offset, offset + safePageSize),
    total,
    page: safePage,
    pageSize: safePageSize,
    totalPages,
    summary,
  };
}

export async function getAdminUserById(id) {
  const row = await User.findByPk(id, {
    attributes: ADMIN_USER_ATTRIBUTES,
    ...tx(),
    raw: true,
  });
  if (!row) return undefined;
  const [enriched] = await enrichUsers([row]);
  return enriched;
}

export async function createAdminUser(input, actor) {
  const targetAdminRole = normalizeAdminRole(input.adminRole);
  if (
    targetAdminRole !== 'none' &&
    !hasPermission(actor.adminRole, 'rbac:manage')
  ) {
    throw new ApiError(
      403,
      'Hanya Super Admin yang dapat menetapkan peran RBAC admin.',
    );
  }

  const normalizedEmail = input.email.toLowerCase();
  if (await findUserByEmail(normalizedEmail)) {
    const error = new ApiError(409, 'Alamat email ini sudah terdaftar.');
    error.field = 'email';
    throw error;
  }

  const passwordHash = await hashPassword(input.password);
  const nowIso = new Date().toISOString();
  const markComplete = Boolean(input.markProfileComplete);

  const created = await addUser({
    name: input.name,
    email: normalizedEmail,
    password: passwordHash,
    role: input.role,
    adminRole: targetAdminRole,
    status: input.status,
    company: input.company ?? '',
    city: input.city ?? '',
    phone: input.phone ?? '',
    gender: input.gender ?? '',
    privacyVersion: markComplete ? POLICY_VERSION : '',
    termsVersion: markComplete ? POLICY_VERSION : '',
    consentedAt: markComplete ? nowIso : null,
  });
  if (!created) {
    const error = new ApiError(409, 'Alamat email ini sudah terdaftar.');
    error.field = 'email';
    throw error;
  }

  return getAdminUserById(created.id);
}

export async function updateAdminUser(id, patch, actor) {
  return transaction(async () => {
    const target = await User.findByPk(id, { ...tx(), raw: true });
    if (!target) {
      throw new ApiError(404, 'Pengguna tidak ditemukan.');
    }

    const isSystemAdmin = canReview(target.email);
    const targetAdminRole = resolveAdminRole(target.adminRole, target.email);

    if (actor.id === id) {
      if (patch.status === 'suspended') {
        throw new ApiError(
          403,
          'Anda tidak dapat menonaktifkan akun Anda sendiri.',
        );
      }
      if (
        patch.adminRole !== undefined &&
        normalizeAdminRole(patch.adminRole) !== targetAdminRole
      ) {
        throw new ApiError(
          403,
          'Anda tidak dapat mengubah peran RBAC akun Anda sendiri.',
        );
      }
    } else if (!canManageTarget(actor.adminRole, targetAdminRole)) {
      throw new ApiError(
        403,
        'Anda tidak memiliki izin untuk mengubah pengguna dengan peran RBAC yang setara atau lebih tinggi.',
      );
    }

    if (
      patch.adminRole !== undefined &&
      normalizeAdminRole(patch.adminRole) !== targetAdminRole
    ) {
      if (!hasPermission(actor.adminRole, 'rbac:manage')) {
        throw new ApiError(
          403,
          'Hanya Super Admin yang dapat mengubah peran RBAC admin.',
        );
      }
      if (isSystemAdmin && patch.adminRole !== 'super_admin') {
        throw new ApiError(
          403,
          'Peran RBAC akun peninjau bawaan sistem tidak dapat diturunkan.',
        );
      }
    }

    if (isSystemAdmin && patch.status === 'suspended') {
      throw new ApiError(
        403,
        'Akun peninjau bawaan sistem tidak dapat dinonaktifkan.',
      );
    }

    const updates = {};
    if (patch.name !== undefined) updates.name = patch.name;
    if (patch.email !== undefined) {
      const normalizedEmail = patch.email.toLowerCase();
      if (normalizedEmail !== target.email.toLowerCase()) {
        const existing = await User.findOne({
          where: { email: normalizedEmail, id: { [Op.ne]: id } },
          attributes: ['id'],
          ...tx(),
          raw: true,
        });
        if (existing) {
          const error = new ApiError(409, 'Alamat email ini sudah terdaftar.');
          error.field = 'email';
          throw error;
        }
        updates.email = normalizedEmail;
      }
    }
    if (patch.role !== undefined) updates.role = patch.role;
    if (patch.adminRole !== undefined) {
      updates.adminRole = normalizeAdminRole(patch.adminRole);
    }
    if (patch.status !== undefined) {
      updates.status = patch.status === 'suspended' ? 'suspended' : 'active';
    }
    if (patch.company !== undefined) updates.company = patch.company;
    if (patch.city !== undefined) updates.city = patch.city;
    if (patch.phone !== undefined) updates.phone = patch.phone;
    if (patch.gender !== undefined) updates.gender = patch.gender;

    if (patch.password) {
      updates.password = await hashPassword(patch.password);
    }

    const finalPhone =
      updates.phone !== undefined ? updates.phone : target.phone;
    const finalGender =
      updates.gender !== undefined ? updates.gender : target.gender;

    if (patch.markProfileComplete === true) {
      if (!finalPhone || !finalGender) {
        const error = new ApiError(
          400,
          'Nomor ponsel dan jenis kelamin wajib diisi untuk menandai profil lengkap.',
        );
        error.field = !finalPhone ? 'phone' : 'gender';
        throw error;
      }
      updates.privacyVersion = POLICY_VERSION;
      updates.termsVersion = POLICY_VERSION;
      updates.consentedAt = target.consentedAt || new Date().toISOString();
    } else if (patch.markProfileComplete === false) {
      updates.privacyVersion = '';
      updates.termsVersion = '';
      updates.consentedAt = null;
    }

    if (Object.keys(updates).length > 0) {
      await User.update(updates, { where: { id }, ...tx() });
    }

    const nextStatus =
      updates.status !== undefined ? updates.status : target.status;
    if (
      nextStatus === 'suspended' ||
      (patch.password && actor.id !== id)
    ) {
      await Session.destroy({ where: { userId: id }, ...tx() });
    }

    return getAdminUserById(id);
  });
}

export async function deleteAdminUser(id, actor) {
  return transaction(async () => {
    const target = await User.findByPk(id, { ...tx(), raw: true });
    if (!target) {
      throw new ApiError(404, 'Pengguna tidak ditemukan.');
    }

    if (actor.id === id) {
      throw new ApiError(403, 'Anda tidak dapat menghapus akun Anda sendiri.');
    }

    const isSystemAdmin = canReview(target.email);
    if (isSystemAdmin) {
      throw new ApiError(
        403,
        'Akun peninjau bawaan sistem tidak dapat dihapus.',
      );
    }

    const targetAdminRole = resolveAdminRole(target.adminRole, target.email);
    if (!canManageTarget(actor.adminRole, targetAdminRole)) {
      throw new ApiError(
        403,
        'Anda tidak memiliki izin untuk menghapus pengguna dengan peran RBAC yang setara atau lebih tinggi.',
      );
    }

    // Application.userId does not have ON DELETE CASCADE.
    await Application.destroy({ where: { userId: id }, ...tx() });
    await Session.destroy({ where: { userId: id }, ...tx() });
    await User.destroy({ where: { id }, ...tx() });

    return {
      deleted: true,
      id,
      email: target.email,
      name: target.name,
    };
  });
}
