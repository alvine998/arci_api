import { test } from 'node:test';
import assert from 'node:assert/strict';
import { login, request } from './support.js';

let sessions;
async function getSessions() {
  if (!sessions) {
    sessions = {
      admin: await login('peninjau'),
      user: await login('responden'),
      creator: await login('individu'),
      company: await login('perusahaan'),
    };
  }
  return sessions;
}

async function loginByEmail(email, password) {
  const { challengeId } = await request('POST', '/login', 202, {
    email,
    password,
  });
  return request('POST', '/auth/otp/verify', 200, {
    challengeId,
    code: '123456',
  });
}

test('admin users and rbac endpoints require users:read permission', async () => {
  await request('GET', '/admin/users', 401);
  await request('GET', '/admin/rbac', 401);

  const { user, creator, company } = await getSessions();
  for (const token of [user.token, creator.token, company.token]) {
    await request('GET', '/admin/users', 403, undefined, token);
    await request('GET', '/admin/rbac', 403, undefined, token);
    await request('POST', '/admin/users', 403, {}, token);
  }
});

test('returns RBAC role definitions and all demo users without leaking secrets', async () => {
  const { admin } = await getSessions();

  const rbac = await request('GET', '/admin/rbac', 200, undefined, admin.token);
  assert.equal(rbac.roles.length, 5);
  assert.ok(rbac.permissions.includes('rbac:manage'));
  assert.ok(rbac.permissions.includes('users:delete'));

  const res = await request(
    'GET',
    '/admin/users',
    200,
    undefined,
    admin.token,
  );
  assert.equal(res.total, 5);
  assert.equal(res.items.length, 5);
  assert.equal(res.summary.adminCount, 1);
  assert.equal(res.summary.suspendedCount, 0);
  assert.equal(res.summary.rbacCounts.super_admin, 1);
  assert.equal(res.summary.rbacCounts.none, 4);
  assert.equal(res.summary.totalPointsBalance, 125);

  for (const item of res.items) {
    assert.equal('password' in item, false);
    assert.equal('googleSubject' in item, false);
    assert.equal(item.status, 'active');
    assert.ok(Array.isArray(item.permissions));
  }

  const reviewer = res.items.find(u => u.email === 'peninjau@arci.test');
  assert.ok(reviewer);
  assert.equal(reviewer.adminRole, 'super_admin');
  assert.equal(reviewer.isSystemAdmin, true);
  assert.equal(reviewer.canReview, true);
  assert.ok(reviewer.permissions.includes('rbac:manage'));
});

test('supports filtering, search, sorting, and pagination', async () => {
  const { admin } = await getSessions();

  const adminOnly = await request(
    'GET',
    '/admin/users?role=admin',
    200,
    undefined,
    admin.token,
  );
  assert.equal(adminOnly.total, 1);
  assert.equal(adminOnly.items[0].email, 'peninjau@arci.test');
  assert.equal(adminOnly.summary.totalAll, 5);

  const superAdmins = await request(
    'GET',
    '/admin/users?adminRole=super_admin',
    200,
    undefined,
    admin.token,
  );
  assert.equal(superAdmins.total, 1);

  const companyOnly = await request(
    'GET',
    '/admin/users?role=company',
    200,
    undefined,
    admin.token,
  );
  assert.equal(companyOnly.total, 1);
  assert.equal(companyOnly.items[0].email, 'perusahaan@arci.test');

  const pendingApps = await request(
    'GET',
    '/admin/users?applicationStatus=pending',
    200,
    undefined,
    admin.token,
  );
  assert.equal(pendingApps.total, 1);
  assert.equal(pendingApps.items[0].email, 'pemohon@arci.test');

  const searched = await request(
    'GET',
    '/admin/users?search=Ruang+Kota',
    200,
    undefined,
    admin.token,
  );
  assert.equal(searched.total, 1);
  assert.equal(searched.items[0].email, 'perusahaan@arci.test');

  const byPoints = await request(
    'GET',
    '/admin/users?sortBy=points',
    200,
    undefined,
    admin.token,
  );
  assert.equal(byPoints.items[0].email, 'responden@arci.test');
  assert.equal(byPoints.items[0].pointsBalance, 125);

  const page1 = await request(
    'GET',
    '/admin/users?page=1&pageSize=2&sortBy=name',
    200,
    undefined,
    admin.token,
  );
  const page2 = await request(
    'GET',
    '/admin/users?page=2&pageSize=2&sortBy=name',
    200,
    undefined,
    admin.token,
  );
  assert.equal(page1.items.length, 2);
  assert.equal(page2.items.length, 2);
  assert.ok(
    page2.items.every(row2 => !page1.items.some(row1 => row1.id === row2.id)),
  );
});

test('super_admin can CRUD users, suspend/revoke sessions, and delete users with applications', async () => {
  const { admin } = await getSessions();

  // Create
  const created = await request(
    'POST',
    '/admin/users',
    201,
    {
      name: 'Pengguna Baru CRUD',
      email: 'crud-user@arci.test',
      password: 'CrudPassword123!',
      role: 'respondent',
      adminRole: 'none',
      status: 'active',
      company: '',
      city: 'Surabaya',
      phone: '081234567899',
      gender: 'female',
      markProfileComplete: true,
    },
    admin.token,
  );
  assert.equal(created.email, 'crud-user@arci.test');
  assert.equal(created.phone, '+6281234567899');
  assert.equal(created.profileComplete, true);
  assert.equal('password' in created, false);

  // Duplicate email returns 409
  await request(
    'POST',
    '/admin/users',
    409,
    {
      name: 'Duplikat',
      email: 'crud-user@arci.test',
      password: 'CrudPassword123!',
    },
    admin.token,
  );

  // Read detail + 404
  const fetched = await request(
    'GET',
    `/admin/users/${created.id}`,
    200,
    undefined,
    admin.token,
  );
  assert.equal(fetched.id, created.id);
  await request('GET', '/admin/users/tidak-ada-id', 404, undefined, admin.token);

  // Log in as new user and submit a surveyor application
  const userSession = await loginByEmail(
    'crud-user@arci.test',
    'CrudPassword123!',
  );
  await request(
    'POST',
    '/surveyor/application',
    201,
    {
      kind: 'individual',
      fullName: 'Pengguna Baru CRUD',
      company: '',
      registrationNumber: '',
      referenceUrl: 'https://example.org',
      purpose: 'Menguji hapus pengguna yang memiliki pengajuan.',
    },
    userSession.token,
  );

  // Update profile & password reset
  const updated = await request(
    'PATCH',
    `/admin/users/${created.id}`,
    200,
    {
      name: 'Pengguna CRUD Diubah',
      city: 'Yogyakarta',
      role: 'individual',
      password: 'NewCrudPassword456!',
    },
    admin.token,
  );
  assert.equal(updated.name, 'Pengguna CRUD Diubah');
  assert.equal(updated.city, 'Yogyakarta');
  assert.equal(updated.role, 'individual');
  // Password change revokes previous session
  await request('GET', '/account', 401, undefined, userSession.token);

  // Login with updated email and new password succeeds (fresh email avoids 60s OTP cooldown)
  const renamed = await request(
    'PATCH',
    `/admin/users/${created.id}`,
    200,
    { email: 'crud-user-relogin@arci.test' },
    admin.token,
  );
  assert.equal(renamed.email, 'crud-user-relogin@arci.test');
  const relogin = await loginByEmail(
    'crud-user-relogin@arci.test',
    'NewCrudPassword456!',
  );
  assert.equal(relogin.account.id, created.id);

  // Suspend revokes session and blocks login
  const suspended = await request(
    'PATCH',
    `/admin/users/${created.id}`,
    200,
    { status: 'suspended' },
    admin.token,
  );
  assert.equal(suspended.status, 'suspended');
  await request('GET', '/account', 401, undefined, relogin.token);
  await request('POST', '/login', 403, {
    email: 'crud-user-relogin@arci.test',
    password: 'NewCrudPassword456!',
  });

  // Reactivate restores active status and allows login with fresh email (avoids 60s OTP cooldown)
  const reactivated = await request(
    'PATCH',
    `/admin/users/${created.id}`,
    200,
    { status: 'active', email: 'crud-user-active@arci.test' },
    admin.token,
  );
  assert.equal(reactivated.status, 'active');
  await loginByEmail('crud-user-active@arci.test', 'NewCrudPassword456!');

  // Delete succeeds even though user has a pending application
  const deleted = await request(
    'DELETE',
    `/admin/users/${created.id}`,
    200,
    undefined,
    admin.token,
  );
  assert.equal(deleted.deleted, true);
  assert.equal(deleted.id, created.id);
  await request(
    'GET',
    `/admin/users/${created.id}`,
    404,
    undefined,
    admin.token,
  );

  // Activity logs must never contain passwords
  const logs = await request(
    'GET',
    '/admin/activity-logs?page=1&pageSize=100',
    200,
    undefined,
    admin.token,
  );
  const serialized = JSON.stringify(logs.items);
  assert.equal(serialized.includes('CrudPassword123!'), false);
  assert.equal(serialized.includes('NewCrudPassword456!'), false);
});

test('enforces full RBAC hierarchy and self/system protection rules', async () => {
  const { admin: superAdmin } = await getSessions();

  const createRoleUser = async (email, adminRole) => {
    const user = await request(
      'POST',
      '/admin/users',
      201,
      {
        name: `User ${adminRole}`,
        email,
        password: 'RbacPassword123!',
        role: 'respondent',
        adminRole,
        status: 'active',
        phone: '081200001111',
        gender: 'male',
        markProfileComplete: true,
      },
      superAdmin.token,
    );
    const session = await loginByEmail(email, 'RbacPassword123!');
    return { user, token: session.token };
  };

  const viewer = await createRoleUser('rbac-viewer@arci.test', 'viewer');
  const reviewer = await createRoleUser('rbac-reviewer@arci.test', 'reviewer');
  const midAdmin = await createRoleUser('rbac-admin@arci.test', 'admin');
  const targetUser = await createRoleUser('rbac-target@arci.test', 'none');

  // Viewer: read-only access
  await request('GET', '/admin/users', 200, undefined, viewer.token);
  await request('GET', '/admin/rbac', 200, undefined, viewer.token);
  await request('GET', '/review/applications', 200, undefined, viewer.token);
  await request('GET', '/admin/rewards', 200, undefined, viewer.token);
  await request('GET', '/admin/activity-logs', 200, undefined, viewer.token);
  await request('POST', '/admin/users', 403, {}, viewer.token);
  await request(
    'PATCH',
    `/admin/users/${targetUser.user.id}`,
    403,
    { city: 'Medan' },
    viewer.token,
  );
  await request(
    'DELETE',
    `/admin/users/${targetUser.user.id}`,
    403,
    undefined,
    viewer.token,
  );
  await request(
    'POST',
    '/admin/rewards',
    403,
    {
      title: 'Ditolak',
      description: 'Tidak boleh dibuat viewer.',
      category: 'Voucher',
      pointsCost: 10,
      stock: 1,
      imageUrl: '',
      active: true,
    },
    viewer.token,
  );

  // Reviewer: can manage rewards, cannot mutate users
  await request('GET', '/admin/users', 200, undefined, reviewer.token);
  const reward = await request(
    'POST',
    '/admin/rewards',
    201,
    {
      title: 'Hadiah Reviewer RBAC',
      description: 'Dibuat oleh reviewer.',
      category: 'Voucher',
      pointsCost: 50,
      stock: 5,
      imageUrl: '',
      active: true,
    },
    reviewer.token,
  );
  await request(
    'DELETE',
    `/admin/rewards/${reward.id}`,
    200,
    undefined,
    reviewer.token,
  );
  await request(
    'POST',
    '/admin/users',
    403,
    {
      name: 'Blocked',
      email: 'blocked-by-reviewer@arci.test',
      password: 'Password1234!',
    },
    reviewer.token,
  );
  await request(
    'PATCH',
    `/admin/users/${targetUser.user.id}`,
    403,
    { city: 'Depok' },
    reviewer.token,
  );
  await request(
    'DELETE',
    `/admin/users/${targetUser.user.id}`,
    403,
    undefined,
    reviewer.token,
  );

  // Admin: can CRUD lower-tier users (none/viewer/reviewer)
  const createdByAdmin = await request(
    'POST',
    '/admin/users',
    201,
    {
      name: 'Dibuat Admin',
      email: 'created-by-admin@arci.test',
      password: 'Password1234!',
      role: 'respondent',
      adminRole: 'none',
    },
    midAdmin.token,
  );
  await request(
    'PATCH',
    `/admin/users/${createdByAdmin.id}`,
    200,
    { city: 'Semarang' },
    midAdmin.token,
  );
  // Admin cannot assign or modify adminRole
  await request(
    'POST',
    '/admin/users',
    403,
    {
      name: 'Blocked Role',
      email: 'blocked-role@arci.test',
      password: 'Password1234!',
      adminRole: 'viewer',
    },
    midAdmin.token,
  );
  await request(
    'PATCH',
    `/admin/users/${createdByAdmin.id}`,
    403,
    { adminRole: 'reviewer' },
    midAdmin.token,
  );
  // Admin cannot update/delete super_admin
  await request(
    'PATCH',
    `/admin/users/${superAdmin.account.id}`,
    403,
    { name: 'Hack' },
    midAdmin.token,
  );
  await request(
    'DELETE',
    `/admin/users/${superAdmin.account.id}`,
    403,
    undefined,
    midAdmin.token,
  );
  // Admin can delete lower-tier user
  await request(
    'DELETE',
    `/admin/users/${createdByAdmin.id}`,
    200,
    undefined,
    midAdmin.token,
  );

  // Self & system admin protection for super_admin
  await request(
    'DELETE',
    `/admin/users/${superAdmin.account.id}`,
    403,
    undefined,
    superAdmin.token,
  );
  await request(
    'PATCH',
    `/admin/users/${superAdmin.account.id}`,
    403,
    { status: 'suspended' },
    superAdmin.token,
  );
  await request(
    'PATCH',
    `/admin/users/${superAdmin.account.id}`,
    403,
    { adminRole: 'viewer' },
    superAdmin.token,
  );

  // Clean up test accounts
  for (const item of [viewer, reviewer, midAdmin, targetUser]) {
    await request(
      'DELETE',
      `/admin/users/${item.user.id}`,
      200,
      undefined,
      superAdmin.token,
    );
  }
});

test('detects incomplete newly registered users', async () => {
  const { admin } = await getSessions();

  const { challengeId } = await request('POST', '/register', 202, {
    name: 'User Belum Lengkap',
    email: 'belum-lengkap@arci.test',
    password: 'PasswordBaru1234',
  });
  await request('POST', '/auth/otp/verify', 200, {
    challengeId,
    code: '123456',
  });

  const incomplete = await request(
    'GET',
    '/admin/users?profileStatus=incomplete',
    200,
    undefined,
    admin.token,
  );
  assert.equal(incomplete.total, 1);
  assert.equal(incomplete.items[0].email, 'belum-lengkap@arci.test');
  assert.equal(incomplete.items[0].profileComplete, false);
  assert.equal(incomplete.items[0].consentedAt, null);
  assert.equal(incomplete.summary.profileIncompleteCount, 1);

  const emptySearch = await request(
    'GET',
    '/admin/users?search=tidak-mungkin-ada-xyz-999',
    200,
    undefined,
    admin.token,
  );
  assert.equal(emptySearch.total, 0);
  assert.deepEqual(emptySearch.items, []);
  assert.equal(emptySearch.summary.totalAll, 0);
});

test('supports dynamic RBAC role CRUD, live permission enforcement, and protections', async () => {
  const { admin: superAdmin, user: respondent } = await getSessions();

  // Non-super_admin without rbac:manage cannot mutate RBAC roles
  await request(
    'POST',
    '/admin/rbac/roles',
    403,
    {
      id: 'blocked_role',
      label: 'Blocked',
      level: 1,
      permissions: ['users:read'],
    },
    respondent.token,
  );

  // Create custom RBAC role
  const createdRole = await request(
    'POST',
    '/admin/rbac/roles',
    201,
    {
      id: 'support_ops',
      label: 'Support Ops',
      description: 'Tim operasional khusus melihat log dan pengguna.',
      level: 2,
      permissions: ['users:read', 'logs:read'],
    },
    superAdmin.token,
  );
  assert.equal(createdRole.id, 'support_ops');
  assert.equal(createdRole.isSystem, false);
  assert.equal(createdRole.userCount, 0);

  // Duplicate role id returns 409
  await request(
    'POST',
    '/admin/rbac/roles',
    409,
    {
      id: 'support_ops',
      label: 'Duplikat',
      level: 1,
      permissions: [],
    },
    superAdmin.token,
  );

  // Assign custom role to a new user and verify live permissions
  const opsUser = await request(
    'POST',
    '/admin/users',
    201,
    {
      name: 'Staff Support Ops',
      email: 'ops-rbac@arci.test',
      password: 'OpsPassword123!',
      role: 'respondent',
      adminRole: 'support_ops',
      status: 'active',
      phone: '081299990001',
      gender: 'female',
      markProfileComplete: true,
    },
    superAdmin.token,
  );
  assert.equal(opsUser.adminRole, 'support_ops');
  assert.equal(opsUser.canReview, true);

  const opsSession = await loginByEmail('ops-rbac@arci.test', 'OpsPassword123!');
  await request('GET', '/admin/users', 200, undefined, opsSession.token);
  await request('GET', '/admin/activity-logs', 200, undefined, opsSession.token);
  await request('GET', '/admin/rewards', 403, undefined, opsSession.token);

  // Edit custom role live: add rewards:read, remove logs:read
  const editedRole = await request(
    'PATCH',
    '/admin/rbac/roles/support_ops',
    200,
    {
      label: 'Support Ops Plus',
      permissions: ['users:read', 'rewards:read'],
    },
    superAdmin.token,
  );
  assert.equal(editedRole.label, 'Support Ops Plus');
  assert.equal(editedRole.userCount, 1);

  await request('GET', '/admin/rewards', 200, undefined, opsSession.token);
  await request('GET', '/admin/activity-logs', 403, undefined, opsSession.token);

  // Cannot delete custom role while still assigned to a user (409)
  await request(
    'DELETE',
    '/admin/rbac/roles/support_ops',
    409,
    undefined,
    superAdmin.token,
  );

  // Cannot delete built-in system role (403)
  await request(
    'DELETE',
    '/admin/rbac/roles/viewer',
    403,
    undefined,
    superAdmin.token,
  );

  // Can edit built-in system role permissions live, then restore
  const originalViewer = (
    await request('GET', '/admin/rbac', 200, undefined, superAdmin.token)
  ).roles.find(r => r.id === 'viewer');
  const updatedViewer = await request(
    'PATCH',
    '/admin/rbac/roles/viewer',
    200,
    { permissions: ['users:read', 'logs:read', 'rewards:read'] },
    superAdmin.token,
  );
  assert.equal(updatedViewer.permissions.includes('applications:read'), false);
  await request(
    'PATCH',
    '/admin/rbac/roles/viewer',
    200,
    { permissions: originalViewer.permissions },
    superAdmin.token,
  );

  // super_admin locked permissions (users:read, rbac:manage) cannot be stripped
  const safeSuper = await request(
    'PATCH',
    '/admin/rbac/roles/super_admin',
    200,
    { permissions: [] },
    superAdmin.token,
  );
  assert.ok(safeSuper.permissions.includes('users:read'));
  assert.ok(safeSuper.permissions.includes('rbac:manage'));
  // Restore full super_admin permissions
  await request(
    'PATCH',
    '/admin/rbac/roles/super_admin',
    200,
    {
      permissions: [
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
      ],
    },
    superAdmin.token,
  );

  // Unassign & delete test user, then delete unused custom role
  await request(
    'DELETE',
    `/admin/users/${opsUser.id}`,
    200,
    undefined,
    superAdmin.token,
  );
  const deletedRole = await request(
    'DELETE',
    '/admin/rbac/roles/support_ops',
    200,
    undefined,
    superAdmin.token,
  );
  assert.equal(deletedRole.deleted, true);
  assert.equal(deletedRole.id, 'support_ops');
});
