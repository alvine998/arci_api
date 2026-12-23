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

test('admin activity logs require reviewer authentication', async () => {
  await request('GET', '/admin/activity-logs', 401);

  const { user, creator } = await getSessions();
  await request('GET', '/admin/activity-logs', 403, undefined, user.token);
  await request('GET', '/admin/activity-logs', 403, undefined, creator.token);
});

test('tracks admin and user API calls while stripping secrets and skipping self-logs', async () => {
  const { admin, user, company } = await getSessions();

  // Failed login should log as anonymous client_error without password
  await request('POST', '/login', 401, {
    email: 'peninjau@arci.test',
    password: 'WrongPasswordSecret123!',
  });

  // User actions
  await request('GET', '/account', 200, undefined, user.token);
  await request(
    'PATCH',
    '/account',
    200,
    { name: 'Rani Log Test', city: 'Bandung' },
    user.token,
  );
  await request('GET', '/surveys', 200, undefined, user.token);

  // Survey publish, toggle, and response
  const published = await request(
    'POST',
    '/studio',
    201,
    {
      title: 'Survei Pelacakan Log',
      description: 'Survei uji pencatatan aktivitas per endpoint.',
      category: 'Technology',
      points: 50,
      questions: [
        {
          prompt: 'Apakah log berjalan?',
          type: 'choice',
          options: ['Ya', 'Tidak'],
        },
      ],
      fields: [],
    },
    company.token,
  );
  await request(
    'PATCH',
    `/studio/${published.id}`,
    200,
    { active: true },
    company.token,
  );
  await request(
    'POST',
    `/surveys/${published.id}/responses`,
    201,
    { answers: ['Ya'] },
    user.token,
  );

  // Admin actions
  await request('GET', '/review/applications', 200, undefined, admin.token);
  const reward = await request(
    'POST',
    '/admin/rewards',
    201,
    {
      title: 'Hadiah Uji Log',
      description: 'Dibuat saat pengujian activity log.',
      category: 'Voucher',
      pointsCost: 25,
      stock: 10,
      imageUrl: '',
      active: true,
    },
    admin.token,
  );
  await request('DELETE', `/admin/rewards/${reward.id}`, 200, undefined, admin.token);

  // Non-existent route logs 404
  await request('GET', '/missing-endpoint-for-log-test', 404, undefined, admin.token);

  // Temp login & logout to verify logout actor capture & secret redaction
  const temp = await login('pemohon');
  await request('POST', '/logout', 200, {}, temp.token);

  // Query all logs (pageSize 100)
  const all = await request(
    'GET',
    '/admin/activity-logs?page=1&pageSize=100',
    200,
    undefined,
    admin.token,
  );
  assert.ok(all.total > 0);
  assert.ok(all.summary.adminCount > 0);
  assert.ok(all.summary.userCount > 0);
  assert.ok(all.summary.anonymousCount > 0);
  assert.ok(all.summary.clientErrorCount > 0);
  assert.ok(all.summary.last24hCount > 0);

  // Must never log itself
  assert.ok(
    all.items.every(item => !item.path.startsWith('/api/admin/activity-logs')),
  );

  // Must never leak passwords, tokens, or OTP codes in details
  for (const item of all.items) {
    const serialized = JSON.stringify(item.details ?? {});
    assert.ok(!serialized.includes('ContohArci2468'));
    assert.ok(!serialized.includes('WrongPasswordSecret123!'));
    assert.ok(!serialized.includes('123456'));
    assert.ok(!serialized.includes(admin.token));
    assert.ok(!serialized.includes(temp.token));
  }

  // Verify specific tracked actions
  assert.ok(
    all.items.some(
      item =>
        item.action === 'reward.create' &&
        item.actorType === 'admin' &&
        item.resourceId === reward.id &&
        item.statusCode === 201,
    ),
  );
  assert.ok(
    all.items.some(
      item =>
        item.action === 'reward.delete' &&
        item.actorType === 'admin' &&
        item.resourceId === reward.id &&
        item.statusCode === 200,
    ),
  );
  assert.ok(
    all.items.some(
      item =>
        item.action === 'studio.publish' &&
        item.actorType === 'user' &&
        item.resourceId === published.id,
    ),
  );
  assert.ok(
    all.items.some(
      item =>
        item.action === 'survey.respond' &&
        item.actorType === 'user' &&
        item.resourceId === published.id,
    ),
  );
  assert.ok(
    all.items.some(
      item =>
        item.action === 'auth.logout' &&
        item.actorEmail === 'pemohon@arci.test' &&
        item.statusCode === 200,
    ),
  );
  assert.ok(
    all.items.some(
      item =>
        item.action === 'auth.login' &&
        item.actorType === 'anonymous' &&
        item.statusCode === 401 &&
        item.outcome === 'client_error',
    ),
  );
  assert.ok(
    all.items.some(
      item =>
        item.path === '/api/missing-endpoint-for-log-test' &&
        item.statusCode === 404 &&
        item.outcome === 'client_error',
    ),
  );
});

test('supports filtering, search, pagination, and summary counts', async () => {
  const { admin } = await getSessions();

  const adminOnly = await request(
    'GET',
    '/admin/activity-logs?actorType=admin&category=reward',
    200,
    undefined,
    admin.token,
  );
  assert.ok(adminOnly.items.length > 0);
  assert.ok(adminOnly.items.every(item => item.actorType === 'admin'));
  assert.ok(adminOnly.items.every(item => item.category === 'reward'));
  // Tab counts come from baseWhere (excluding actorType filter)
  assert.ok(adminOnly.summary.totalAll >= adminOnly.summary.adminCount);

  const searchRes = await request(
    'GET',
    '/admin/activity-logs?search=Hadiah+Uji+Log&method=POST',
    200,
    undefined,
    admin.token,
  );
  assert.ok(searchRes.items.length >= 1);
  assert.ok(searchRes.items.every(item => item.method === 'POST'));

  const page1 = await request(
    'GET',
    '/admin/activity-logs?page=1&pageSize=3',
    200,
    undefined,
    admin.token,
  );
  const page2 = await request(
    'GET',
    '/admin/activity-logs?page=2&pageSize=3',
    200,
    undefined,
    admin.token,
  );
  assert.equal(page1.items.length, 3);
  assert.equal(page1.page, 1);
  assert.equal(page1.pageSize, 3);
  assert.ok(page1.totalPages >= 2);
  assert.ok(
    page2.items.every(row2 => !page1.items.some(row1 => row1.id === row2.id)),
  );
});
