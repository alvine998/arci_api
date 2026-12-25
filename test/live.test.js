import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, test } from 'node:test';

Object.assign(process.env, {
  NODE_ENV: 'test',
  ARCI_DB_NAME: 'arci_test_live',
  ARCI_DEMO: '0',
  ARCI_SEED: '0',
  ARCI_RESEND_API_KEY: '',
  RESEND_API_KEY: '',
  ARCI_RESEND_FROM: '',
  ARCI_OTP_FROM: '',
  ARCI_GOOGLE_CLIENT_ID: 'test-client',
  ARCI_GOOGLE_CLIENT_SECRET: 'test-secret',
  ARCI_GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback',
});
const { createApp } = await import('../src/app.js');
const { closeDatabase, User } = await import('../src/database/index.js');
const app = await createApp();
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}/api`;
after(() => server.close(() => closeDatabase()));

function post(path, body) {
  return fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('live mode has no demo data or OTP fallback without Resend', async () => {
  assert.deepEqual(await (await fetch(base + '/auth/options')).json(), {
    google: true,
    demo: false,
  });
  assert.deepEqual(await (await fetch(base + '/surveys')).json(), []);
  assert.equal((await post('/auth/google/demo')).status, 404);
  const signup = await post('/register', {
    name: 'User',
    email: 'responden@arci.test',
    password: 'ContohArci2468',
  });
  assert.equal(signup.status, 503);
  assert.ok(!('demoCode' in (await signup.json())));
  assert.equal(await User.count(), 0);
});

test('Google state, polling and cancellation work without contacting Google', async () => {
  const { url, pollToken } = await (await post('/auth/google/start')).json();
  const params = new URL(url).searchParams;
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.equal(
    params.get('redirect_uri'),
    process.env.ARCI_GOOGLE_REDIRECT_URI,
  );
  const poll = () => post('/auth/google/status', { pollToken });
  assert.deepEqual(await (await poll()).json(), { status: 'pending' });
  const callback = await fetch(
    base +
      '/auth/google/callback?error=access_denied&state=' +
      params.get('state'),
  );
  assert.equal(callback.status, 400);
  assert.match((await (await poll()).json()).error, /dibatalkan/);
  assert.match((await (await poll()).json()).error, /habis/);
});
