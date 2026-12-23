import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, test } from 'node:test';

Object.assign(process.env, {
  NODE_ENV: 'test',
  ARCI_DB_NAME: 'arci_test_google_demo',
  ARCI_DEMO: '1',
  ARCI_SEED: '1',
  ARCI_REVIEWER_EMAILS: '',
  ARCI_GOOGLE_CLIENT_ID: 'test-demo-client',
  ARCI_GOOGLE_CLIENT_SECRET: 'test-demo-secret',
  ARCI_GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback',
});

const { createApp } = await import('../src/app.js');
const { closeDatabase } = await import('../src/database/index.js');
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

test('Google OAuth works alongside demo mode without affecting demo accounts', async () => {
  assert.deepEqual(await (await fetch(base + '/auth/options')).json(), {
    google: true,
    demo: true,
  });

  // Real Google OAuth flow is enabled in demo mode when credentials are set.
  const startRes = await post('/auth/google/start');
  assert.equal(startRes.status, 200);
  const { url, pollToken } = await startRes.json();
  const params = new URL(url).searchParams;
  assert.equal(params.get('client_id'), process.env.ARCI_GOOGLE_CLIENT_ID);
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

  // Existing demo Google simulation and demo accounts remain intact.
  const demoChallengeRes = await post('/auth/google/demo');
  assert.equal(demoChallengeRes.status, 202);
  const demoChallenge = await demoChallengeRes.json();
  assert.equal(demoChallenge.demoCode, '123456');

  const demoLoginRes = await post('/login', {
    email: 'responden@arci.test',
    password: 'ContohArci2468',
  });
  assert.equal(demoLoginRes.status, 202);
  const demoLogin = await demoLoginRes.json();
  const verifyRes = await post('/auth/otp/verify', {
    challengeId: demoLogin.challengeId,
    code: '123456',
  });
  assert.equal(verifyRes.status, 200);
  const session = await verifyRes.json();
  assert.equal(session.account.email, 'responden@arci.test');
});
