import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base, login, request } from './support.js';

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

test('public rewards and rules are seeded and admin routes require reviewer access', async () => {
  const rewards = await request('GET', '/rewards', 200);
  assert.ok(rewards.some(item => item.id === 'seed-reward-kopi'));
  assert.ok(rewards.every(item => item.active === true));

  const rules = await request('GET', '/reward-rules', 200);
  assert.ok(rules.some(item => item.id === 'seed-rule-min-surveys'));
  assert.ok(rules.every(item => item.active === true));

  const { user: respondent } = await getSessions();
  await request('GET', '/admin/rewards', 403, undefined, respondent.token);
  await request('POST', '/admin/rewards', 403, {}, respondent.token);
  await request('PATCH', '/admin/rewards/seed-reward-kopi', 403, { active: false }, respondent.token);
  await request('DELETE', '/admin/rewards/seed-reward-kopi', 403, undefined, respondent.token);

  await request('GET', '/admin/reward-rules', 403, undefined, respondent.token);
  await request('POST', '/admin/reward-rules', 403, {}, respondent.token);
  await request('PATCH', '/admin/reward-rules/seed-rule-min-surveys', 403, { active: false }, respondent.token);
  await request('DELETE', '/admin/reward-rules/seed-rule-min-surveys', 403, undefined, respondent.token);

  await request('GET', '/admin/redemptions', 403, undefined, respondent.token);
  await request('PATCH', '/admin/redemptions/missing', 403, { status: 'fulfilled' }, respondent.token);
});

test('admin can CRUD rewards and rules with validation', async () => {
  const { admin } = await getSessions();

  await request(
    'POST',
    '/admin/rewards',
    400,
    {
      title: 'Invalid URL',
      description: 'Harus HTTPS',
      category: 'Voucher',
      pointsCost: 10,
      imageUrl: 'http://example.com/image.png',
    },
    admin.token,
  );

  const created = await request(
    'POST',
    '/admin/rewards',
    201,
    {
      title: 'Voucher Buku Rp50.000',
      description: 'Berlaku di toko buku mitra.',
      category: 'Voucher',
      pointsCost: 80,
      stock: 5,
      imageUrl: 'https://example.com/book.png',
      active: true,
    },
    admin.token,
  );
  assert.equal(created.redemptionCount, 0);
  assert.equal(created.stock, 5);

  const adminList = await request('GET', '/admin/rewards', 200, undefined, admin.token);
  assert.ok(adminList.some(item => item.id === created.id));

  const updated = await request(
    'PATCH',
    `/admin/rewards/${created.id}`,
    200,
    { pointsCost: 90, active: false },
    admin.token,
  );
  assert.equal(updated.pointsCost, 90);
  assert.equal(updated.active, false);
  const publicAfterHide = await request('GET', '/rewards', 200);
  assert.ok(!publicAfterHide.some(item => item.id === created.id));

  await request('DELETE', `/admin/rewards/${created.id}`, 200, undefined, admin.token);
  await request('DELETE', `/admin/rewards/${created.id}`, 404, undefined, admin.token);

  // Rules validation & CRUD
  await request(
    'POST',
    '/admin/reward-rules',
    400,
    {
      title: 'General dengan batas',
      description: 'Tidak valid',
      ruleType: 'general',
      threshold: 2,
    },
    admin.token,
  );
  await request(
    'POST',
    '/admin/reward-rules',
    400,
    {
      title: 'Min poin tanpa batas',
      description: 'Tidak valid',
      ruleType: 'min_points',
      threshold: null,
    },
    admin.token,
  );

  const rule = await request(
    'POST',
    '/admin/reward-rules',
    201,
    {
      title: 'Saldo minimal',
      description: 'Perlu minimal 10 poin.',
      ruleType: 'min_points',
      threshold: 10,
      sortOrder: 10,
      active: true,
    },
    admin.token,
  );
  assert.equal(rule.threshold, 10);

  const updatedRule = await request(
    'PATCH',
    `/admin/reward-rules/${rule.id}`,
    200,
    { ruleType: 'general' },
    admin.token,
  );
  assert.equal(updatedRule.ruleType, 'general');
  assert.equal(updatedRule.threshold, null);

  await request(
    'PATCH',
    `/admin/reward-rules/${rule.id}`,
    400,
    { ruleType: 'min_surveys' },
    admin.token,
  );

  const ruleList = await request('GET', '/admin/reward-rules', 200, undefined, admin.token);
  assert.ok(ruleList.some(item => item.id === rule.id));

  await request('DELETE', `/admin/reward-rules/${rule.id}`, 200, undefined, admin.token);
});

test('redemption enforces balance, stock, concurrency, and preserves history after reward delete', async () => {
  const { admin, user } = await getSessions(); // starts with 125 points and 1 completed survey

  const limited = await request(
    'POST',
    '/admin/rewards',
    201,
    {
      title: 'Hadiah Terbatas',
      description: 'Hanya 1 stok tersisa.',
      category: 'Merchandise',
      pointsCost: 100,
      stock: 1,
      active: true,
    },
    admin.token,
  );

  // Insufficient points check against 300-point seeded reward
  await request(
    'POST',
    '/rewards/seed-reward-ewallet/redeem',
    400,
    { note: '081234567890' },
    user.token,
  );

  // Concurrent redemptions for the same limited reward -> only one succeeds
  const redeemCall = () =>
    fetch(base + `/api/rewards/${limited.id}/redeem`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + user.token,
      },
      body: JSON.stringify({ note: 'Kirim ke alamat contoh' }),
    });
  const responses = await Promise.all([redeemCall(), redeemCall()]);
  const statuses = responses.map(r => r.status).sort();
  assert.equal(statuses[0], 201);
  assert.ok([400, 409].includes(statuses[1]), `expected 400/409, got ${statuses[1]}`);

  const successBody = await responses[responses.findIndex(r => r.status === 201)].json();
  assert.equal(successBody.balance, 25);
  assert.equal(successBody.reward.stock, 0);
  assert.equal(successBody.redemption.status, 'pending');

  // Rejecting refunds points and restores stock
  await request(
    'PATCH',
    `/admin/redemptions/${successBody.redemption.id}`,
    400,
    { status: 'rejected', adminNote: '' },
    admin.token,
  );
  const rejected = await request(
    'PATCH',
    `/admin/redemptions/${successBody.redemption.id}`,
    200,
    { status: 'rejected', adminNote: 'Alamat tidak lengkap.' },
    admin.token,
  );
  assert.equal(rejected.status, 'rejected');

  // Cannot process twice
  await request(
    'PATCH',
    `/admin/redemptions/${successBody.redemption.id}`,
    409,
    { status: 'fulfilled', adminNote: 'Sudah dikirim' },
    admin.token,
  );

  // Redeem again after refund & stock restore
  const second = await request(
    'POST',
    `/rewards/${limited.id}/redeem`,
    201,
    { note: 'Alamat lengkap' },
    user.token,
  );
  assert.equal(second.balance, 25);
  assert.equal(second.reward.stock, 0);

  // Fulfill second redemption
  const fulfilled = await request(
    'PATCH',
    `/admin/redemptions/${second.redemption.id}`,
    200,
    { status: 'fulfilled', adminNote: 'Resi DEMO-001' },
    admin.token,
  );
  assert.equal(fulfilled.status, 'fulfilled');

  // Deleting reward keeps redemption history and snapshot
  await request('DELETE', `/admin/rewards/${limited.id}`, 200, undefined, admin.token);
  const history = await request('GET', '/rewards/redemptions', 200, undefined, user.token);
  const kept = history.find(item => item.id === second.redemption.id);
  assert.ok(kept);
  assert.equal(kept.rewardId, null);
  assert.equal(kept.rewardTitle, 'Hadiah Terbatas');
  assert.equal(kept.pointsSpent, 100);
  assert.equal(kept.status, 'fulfilled');
});

test('all enforceable reward rule types block ineligible redemptions', async () => {
  const { admin, creator, company } = await getSessions(); // creator has 0 surveys, 0 points

  // min_surveys blocks creator with 0 surveys
  const cheap = await request(
    'POST',
    '/admin/rewards',
    201,
    {
      title: 'Stiker Arci',
      description: 'Stiker digital.',
      category: 'Merchandise',
      pointsCost: 10,
      stock: 10,
      active: true,
    },
    admin.token,
  );
  await request('POST', `/rewards/${cheap.id}/redeem`, 400, {}, creator.token);

  // Give creator a survey response (created by company) so they have 1 survey and 100 points
  const survey = await request(
    'POST',
    '/studio',
    201,
    {
      title: 'Survei Hadiah',
      description: 'Uji aturan hadiah.',
      category: 'Community',
      points: 100,
      fields: [],
      questions: [{ prompt: 'Suka hadiah?', type: 'choice', options: ['Ya', 'Tidak'] }],
    },
    company.token,
  );
  await request(
    'POST',
    `/surveys/${survey.id}/responses`,
    201,
    { answers: ['Ya'] },
    creator.token,
  );

  // min_points rule
  const minPts = await request(
    'POST',
    '/admin/reward-rules',
    201,
    {
      title: 'Min 200 poin',
      description: 'Saldo harus >= 200.',
      ruleType: 'min_points',
      threshold: 200,
      active: true,
    },
    admin.token,
  );
  await request('POST', `/rewards/${cheap.id}/redeem`, 400, {}, creator.token);
  await request('DELETE', `/admin/reward-rules/${minPts.id}`, 200, undefined, admin.token);

  // max_redemptions_per_reward rule
  const perReward = await request(
    'POST',
    '/admin/reward-rules',
    201,
    {
      title: 'Sekali per hadiah',
      description: 'Hanya 1x per hadiah.',
      ruleType: 'max_redemptions_per_reward',
      threshold: 1,
      active: true,
    },
    admin.token,
  );
  await request('POST', `/rewards/${cheap.id}/redeem`, 201, {}, creator.token);
  await request('POST', `/rewards/${cheap.id}/redeem`, 409, {}, creator.token);
  await request('DELETE', `/admin/reward-rules/${perReward.id}`, 200, undefined, admin.token);

  // cooldown_hours rule
  const cooldown = await request(
    'POST',
    '/admin/reward-rules',
    201,
    {
      title: 'Jeda 24 jam',
      description: 'Tunggu 24 jam.',
      ruleType: 'cooldown_hours',
      threshold: 24,
      active: true,
    },
    admin.token,
  );
  await request('POST', `/rewards/${cheap.id}/redeem`, 409, {}, creator.token);
  await request('DELETE', `/admin/reward-rules/${cooldown.id}`, 200, undefined, admin.token);

  // max_redemptions_per_day rule (creator already has 1 redemption today)
  const perDay = await request(
    'POST',
    '/admin/reward-rules',
    201,
    {
      title: 'Maks 1 per hari',
      description: 'Batas harian 1.',
      ruleType: 'max_redemptions_per_day',
      threshold: 1,
      active: true,
    },
    admin.token,
  );
  await request('POST', `/rewards/${cheap.id}/redeem`, 409, {}, creator.token);
  await request('DELETE', `/admin/reward-rules/${perDay.id}`, 200, undefined, admin.token);

  // Disable seed daily limit? Not needed, still under 3. Verify another redeem succeeds now.
  await request('POST', `/rewards/${cheap.id}/redeem`, 201, {}, creator.token);
});
