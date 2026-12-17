import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base, login, request } from './support.js';

test('health, auth options, public catalog and errors match the client', async () => {
  assert.deepEqual(await request('GET', '/health', 200), { status: 'ok' });
  assert.deepEqual(await request('GET', '/auth/options', 200), {
    google: false,
    demo: true,
  });
  const surveys = await request('GET', '/surveys', 200);
  const poll = surveys.find(s => s.id === 'weekend');
  assert.equal(poll.questions[0].options[0], 'Time outdoors');
  assert.equal(
    poll.questions[0].optionLabels[0],
    'Beraktivitas di luar ruangan',
  );
  assert.ok(!('ownerId' in poll));
  await request('GET', '/account', 401);
  await request('GET', '/missing', 404);
  const malformed = await fetch(base + '/api/login', {
    method: 'POST',
    body: '{',
    headers: { 'Content-Type': 'application/json' },
  });
  assert.equal(malformed.status, 400);
  assert.ok((await malformed.json()).error);
  await request('POST', '/login', 401, {
    email: 'individu@arci.test',
    password: 'wrong-password',
  });
  await request('POST', '/auth/google/start', 503);
  for (const path of ['/privacy', '/terms']) {
    assert.equal((await fetch(base + path)).status, 200);
  }
});

test('only owners see results, explicit consent limits profile data, concurrent retries earn points once', async () => {
  const owner = await login('individu');
  const other = await login('perusahaan');
  const user = await login('responden');
  const profile = await request(
    'PATCH',
    '/account',
    200,
    {
      name: 'Rani',
      city: 'Bandung',
      role: 'company',
      canReview: true,
    },
    user.token,
  );
  assert.equal(profile.canReview, false);
  assert.equal(profile.role, 'respondent');
  assert.ok(!('password' in profile));
  const draft = {
    title: 'Pilihan',
    description: 'Uji',
    category: 'Technology',
    fields: ['city', 'email'],
    points: 25,
    questions: [
      { prompt: 'Pilih', type: 'choice', options: ['Ya', 'Tidak'] },
      { prompt: 'Mengapa?', type: 'text', options: [] },
    ],
  };
  await request('POST', '/studio', 400, { ...draft, points: 0 }, owner.token);
  const poll = await request('POST', '/studio', 201, draft, owner.token);
  const studio = '/studio/' + poll.id;
  const path = '/surveys/' + poll.id + '/responses';
  const body = { answers: ['Ya', 'Cocok'], share: ['city'] };
  await request('GET', studio, 404, undefined, other.token);
  await request('PATCH', studio, 404, { active: false }, other.token);
  await request('POST', path, 400, { ...body, share: ['name'] }, user.token);
  await request('POST', path, 400, { answers: ['OK', 'Alasan'] }, user.token);
  await request('POST', path, 400, { answers: ['Ya'] }, user.token);
  const submit = () =>
    fetch(base + '/api' + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + user.token,
      },
      body: JSON.stringify(body),
    });
  const results = await Promise.all([submit(), submit()]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
  assert.deepEqual(await results[0].json(), await results[1].json());
  const history = await request('GET', '/activity', 200, undefined, user.token);
  assert.equal(
    history.reduce((sum, item) => sum + item.points, 0),
    150,
  );
  const { submissions } = await request(
    'GET',
    studio,
    200,
    undefined,
    owner.token,
  );
  assert.equal(submissions.length, 1);
  assert.deepEqual(submissions[0].profile, { city: 'Bandung' });
  assert.deepEqual(submissions[0].answers, body.answers);
  assert.ok(!('userId' in submissions[0]));
  const owned = await request('GET', '/studio', 200, undefined, owner.token);
  assert.equal(owned[0].responseCount, 1);
  await request('PATCH', studio, 200, { active: false }, owner.token);
  assert.ok(
    !(await request('GET', '/surveys', 200)).some(s => s.id === poll.id),
  );
  await request('POST', path, 404, body, other.token);
  await request('POST', path, 200, body, user.token);
  await request('PATCH', studio, 200, { active: true }, owner.token);
  await request('POST', path, 201, body, other.token);
  await request('POST', '/logout', 200, undefined, user.token);
  await request('GET', '/account', 401, undefined, user.token);
});

test('review queue excludes private reviewer IDs and blocks self-review', async () => {
  const reviewer = await login('peninjau');
  const applicant = await login('pemohon');
  const { application } = await request(
    'GET',
    '/surveyor/application',
    200,
    undefined,
    applicant.token,
  );
  assert.equal(application.status, 'pending');
  await request('GET', '/review/applications', 403, undefined, applicant.token);
  const items = await request(
    'GET',
    '/review/applications',
    200,
    undefined,
    reviewer.token,
  );
  assert.deepEqual(items[0], application);
  assert.ok(items.every(item => !('reviewerId' in item)));
  await request(
    'POST',
    '/surveyor/application',
    201,
    application,
    reviewer.token,
  );
  await request(
    'PATCH',
    '/review/applications/' + reviewer.account.id,
    403,
    { status: 'approved' },
    reviewer.token,
  );
});
