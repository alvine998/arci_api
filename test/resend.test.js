import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, test } from 'node:test';

const sender = 'Arci <noreply@arci.test>';
const reviewer = 'reviewer@arci.test';
Object.assign(process.env, {
  NODE_ENV: 'test',
  ARCI_DB_NAME: 'arci_test_resend',
  ARCI_DEMO: '0',
  ARCI_SEED: '1',
  ARCI_RESEND_API_KEY: 're_test',
  ARCI_RESEND_FROM: sender,
  ARCI_REVIEWER_EMAILS: reviewer,
});

const { createApp } = await import('../src/app.js');
const { closeDatabase } = await import('../src/database/index.js');
const server = (await createApp()).listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}/api`;
after(() => server.close(() => closeDatabase()));

// Keep the original fetch for loopback requests only.
const localFetch = globalThis.fetch;
async function request(path, body, status, token, method = 'POST') {
  const response = await localFetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, status, `${path}: ${data.error}`);
  return data;
}

function mockResend(t) {
  const messages = [];
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    messages.push(JSON.parse(options.body));
    return Response.json({ id: 'accepted' });
  }).mock;
  return { messages, mock };
}

function signup(email) {
  return { email, name: 'Ratna Uji', password: 'ContohSandi2468' };
}

function codeFrom(message) {
  return message.text.match(/\b\d{6}\b/)[0];
}

test('live OTP uses Resend for signup, resend and login without exposing codes', async t => {
  const { messages, mock } = mockResend(t);
  const credentials = signup('otp@arci.test');
  const challenge = await request('/register', credentials, 202);
  const [url, options] = mock.calls[0].arguments;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.Authorization, 'Bearer re_test');
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.ok(options.headers['User-Agent']);
  assert.equal(messages[0].from, sender);
  assert.deepEqual(messages[0].to, [credentials.email]);
  assert.match(messages[0].text, /10 menit/);
  assert.deepEqual(Object.keys(challenge).sort(), [
    'challengeId',
    'emailHint',
    'resendAfter',
  ]);

  const { challengeId } = challenge;
  await request('/auth/otp/resend', { challengeId }, 429);
  assert.equal(messages.length, 1);
  let now = Date.now() + 61_000;
  t.mock.method(Date, 'now', () => now);
  const resent = await request('/auth/otp/resend', { challengeId }, 202);
  assert.deepEqual(resent, challenge);
  await request(
    '/auth/otp/verify',
    { challengeId, code: codeFrom(messages[1]) },
    200,
  );

  now += 61_000;
  const login = await request('/login', credentials, 202);
  assert.equal(messages.length, 3);
  assert.deepEqual(messages[2].to, [credentials.email]);
  await request(
    '/auth/otp/verify',
    {
      challengeId: login.challengeId,
      code: codeFrom(messages[2]),
    },
    200,
  );
});

test('failed sends return 503, hide provider details and preserve a valid prior OTP', async t => {
  const { messages, mock } = mockResend(t);
  const { challengeId } = await request(
    '/register',
    signup('retry@arci.test'),
    202,
  );
  const now = Date.now() + 61_000;
  t.mock.method(Date, 'now', () => now);
  mock.mockImplementation(async () =>
    Response.json({ message: 'private' }, { status: 403 }),
  );
  const failure = await request('/auth/otp/resend', { challengeId }, 503);
  assert.deepEqual(failure, {
    error: 'Kode OTP gagal dikirim. Coba lagi dalam satu menit.',
  });
  await request(
    '/auth/otp/verify',
    { challengeId, code: codeFrom(messages[0]) },
    200,
  );
  mock.mockImplementation(async () => Response.json({}));
  assert.deepEqual(
    await request('/register', signup('bad@arci.test'), 503),
    failure,
  );
  mock.mockImplementation(async () => {
    throw new Error('private');
  });
  assert.deepEqual(
    await request('/register', signup('offline@arci.test'), 503),
    failure,
  );
});

test('application and reward emails go to the requester only after successful writes', async t => {
  const { messages, mock } = mockResend(t);
  async function onboard(email) {
    const { challengeId } = await request('/register', signup(email), 202);
    const session = await request(
      '/auth/otp/verify',
      {
        challengeId,
        code: codeFrom(messages.at(-1)),
      },
      200,
    );
    await request(
      '/account/onboarding',
      {
        name: 'Ratna Uji',
        phone: '081234567890',
        gender: 'female',
        privacyAccepted: true,
        termsAccepted: true,
        policyVersion: '1',
      },
      200,
      session.token,
      'PUT',
    );
    return session;
  }

  const email = 'applicant@arci.test';
  const user = await onboard(email);
  const admin = await onboard(reviewer);
  messages.length = 0;
  const input = {
    kind: 'individual',
    fullName: 'Ratna Uji',
    referenceUrl: 'https://example.org',
    purpose: 'Survei lingkungan.',
  };
  await request('/surveyor/application', input, 201, user.token);
  await request('/surveyor/application', input, 409, user.token);
  const review = `/review/applications/${user.account.id}`;
  await request(review, { status: 'approved' }, 200, admin.token, 'PATCH');
  assert.equal(messages.length, 2);
  assert.match(messages[0].text, /ditinjau/);
  assert.match(messages[1].text, /disetujui/);

  await request(
    '/surveys/weekend/responses',
    { answers: ['Time outdoors'] },
    201,
    user.token,
  );
  const reward = await request(
    '/admin/rewards',
    {
      title: 'Voucher Buku',
      description: 'Buku pilihan',
      category: 'Voucher',
      pointsCost: 10,
    },
    201,
    admin.token,
  );
  const { redemption } = await request(
    `/rewards/${reward.id}/redeem`,
    {},
    201,
    user.token,
  );
  const update = `/admin/redemptions/${redemption.id}`;
  await request(
    update,
    { status: 'rejected', adminNote: 'private' },
    200,
    admin.token,
    'PATCH',
  );
  await request(update, { status: 'fulfilled' }, 409, admin.token, 'PATCH');
  assert.equal(messages.length, 4);
  assert.match(messages[2].text, /Voucher Buku/);
  assert.match(messages[3].text, /dikembalikan/);
  for (const message of messages) {
    assert.deepEqual(message.to, [email]);
    assert.equal(message.from, sender);
    assert.doesNotMatch(message.text, /private/);
  }

  const warn = t.mock.method(console, 'warn', () => {});
  mock.mockImplementation(async () => {
    throw new Error('private');
  });
  const retry = await request(
    `/rewards/${reward.id}/redeem`,
    {},
    201,
    user.token,
  );
  assert.equal(retry.redemption.status, 'pending');
  assert.equal(warn.mock.callCount(), 1);
  assert.doesNotMatch(
    warn.mock.calls[0].arguments.join(' '),
    /private|@|re_test/,
  );
});
