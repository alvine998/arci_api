import { after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { basename } from 'node:path';

process.env.NODE_ENV = 'test';
// Each test file gets an isolated MySQL database so parallel test processes do not collide.
process.env.ARCI_DB_NAME =
  'arci_test_' +
  basename(process.argv[1] ?? 'support', '.js').replace(/[^a-zA-Z0-9_]/g, '_');
process.env.ARCI_DEMO = '1';
process.env.ARCI_SEED = '1';
process.env.ARCI_REVIEWER_EMAILS = '';
process.env.ARCI_GOOGLE_CLIENT_ID = '';
process.env.ARCI_GOOGLE_CLIENT_SECRET = '';
process.env.ARCI_GOOGLE_REDIRECT_URI = '';

const { createApp } = await import('../src/app.js');
const { closeDatabase } = await import('../src/database/index.js');
const app = await createApp();
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
export const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close(() => closeDatabase()));

export async function request(method, path, status, body, token) {
  const result = await fetch(base + '/api' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await result.json();
  assert.equal(
    result.status,
    status,
    `${method} ${path}: ${result.status} ${data.error ?? ''}`,
  );
  return data;
}

export async function login(name) {
  const { challengeId } = await request('POST', '/login', 202, {
    email: `${name}@arci.test`,
    password: 'ContohArci2468',
  });
  return request('POST', '/auth/otp/verify', 200, {
    challengeId,
    code: '123456',
  });
}
