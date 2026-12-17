import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(process.env, {
  ARCI_RATE_API: '12',
  ARCI_RATE_AUTH: '4',
  ARCI_RATE_WRITES: '1',
  ARCI_TRUSTED_PROXIES: 'loopback',
});
const { base, login, request } = await import('./support.js');

function call(ip, path, body) {
  return fetch(base + '/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': ip,
      Origin: 'http://localhost:3000',
    },
    body: JSON.stringify(body),
  });
}

async function checkLimit(response) {
  assert.equal(response.status, 429);
  const seconds = Number(response.headers.get('Retry-After'));
  assert.ok(seconds > 0 && seconds <= 60);
  const data = await response.json();
  assert.equal(data.retryAfter, seconds);
  assert.ok(data.error);
}

test('API quota is per IP and exempts health checks and preflight', async () => {
  const ip = '192.0.2.1';
  for (let i = 0; i < 12; i++) {
    const response = await call(ip, '/surveys');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('RateLimit'), /"api"/);
    await response.json();
  }
  const blocked = await call(ip, '/auth/options');
  await checkLimit(blocked);
  assert.match(
    blocked.headers.get('Access-Control-Expose-Headers'),
    /Retry-After/i,
  );
  assert.equal((await call(ip, '/health')).status, 200);
  const preflight = await fetch(base + '/api/account', {
    method: 'OPTIONS',
    headers: { 'X-Forwarded-For': ip, Origin: 'http://localhost:3000' },
  });
  assert.equal(preflight.status, 204);
  assert.equal((await call('192.0.2.2', '/auth/options')).status, 200);
});

test('authentication quota counts invalid requests but excludes Google polling', async () => {
  const ip = '192.0.2.3';
  for (let i = 0; i < 4; i++) {
    assert.equal((await call(ip, '/login', {})).status, 400);
  }
  await checkLimit(await call(ip, '/register', {}));
  assert.equal((await call(ip, '/auth/google/status', {})).status, 400);
  assert.equal((await call(ip, '/surveys')).status, 200);
});

test('email cooldown includes retry time even below IP quota', async () => {
  const ip = '192.0.2.4';
  const { challengeId } = await (
    await call(ip, '/auth/google/demo', {})
  ).json();
  await checkLimit(await call(ip, '/auth/otp/resend', { challengeId }));
});

test('writes share a quota across endpoints, independent of reads and other accounts', async () => {
  const first = await login('responden');
  const second = await login('individu');
  const profile = { name: 'Arci', city: 'Jakarta' };
  await request('PATCH', '/account', 200, profile, first.token);
  const blocked = await request(
    'POST',
    '/surveys/weekend/responses',
    429,
    { answers: ['Time outdoors'] },
    first.token,
  );
  assert.ok(blocked.retryAfter > 0);
  const activity = await request(
    'GET',
    '/activity',
    200,
    undefined,
    first.token,
  );
  assert.ok(!activity.some(item => item.surveyId === 'weekend'));
  await request('PATCH', '/account', 200, profile, second.token);
});
