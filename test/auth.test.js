import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POLICY_VERSION } from '../src/config/policies.js';
import { request } from './support.js';
const { findUserByEmail } = await import('../src/models/user.js');

const profile = {
  name: 'Ratna Uji',
  phone: '0812 3456 7890',
  gender: 'prefer_not_to_say',
  privacyAccepted: true,
  termsAccepted: true,
  policyVersion: POLICY_VERSION,
};
test('registrasi memerlukan OTP dan profil, lalu akses pembuat survei memerlukan persetujuan', async () => {
  const registration = await request('POST', '/register', 202, {
    name: profile.name,
    email: 'ratna@arci.test',
    password: 'ContohSandi2468',
    role: 'company',
  });
  assert.equal(registration.demoCode, '123456');
  assert.equal(findUserByEmail('ratna@arci.test'), undefined);
  await request('POST', '/auth/otp/verify', 401, {
    challengeId: registration.challengeId,
    code: '654321',
  });
  await request('POST', '/auth/otp/resend', 429, {
    challengeId: registration.challengeId,
  });
  const otp = { challengeId: registration.challengeId, code: '123456' };
  const respondent = await request('POST', '/auth/otp/verify', 200, otp);
  assert.equal(respondent.account.role, 'respondent');
  await request('POST', '/auth/otp/verify', 401, otp);
  await request('GET', '/activity', 403, undefined, respondent.token);
  await request(
    'PUT',
    '/account/onboarding',
    400,
    { ...profile, termsAccepted: false },
    respondent.token,
  );
  const account = await request(
    'PUT',
    '/account/onboarding',
    200,
    profile,
    respondent.token,
  );
  assert.equal(account.profileComplete, true);
  assert.equal(account.phone, '+6281234567890');
  await request('GET', '/activity', 200, undefined, respondent.token);
  const application = {
    kind: 'company',
    fullName: profile.name,
    company: 'Usaha Uji',
    registrationNumber: 'UJI-123',
    referenceUrl: 'https://example.org',
    purpose: 'Survei lingkungan tempat tinggal.',
  };
  await request(
    'POST',
    '/surveyor/application',
    400,
    { ...application, registrationNumber: '' },
    respondent.token,
  );
  await request(
    'POST',
    '/surveyor/application',
    201,
    application,
    respondent.token,
  );
  await request(
    'POST',
    '/surveyor/application',
    409,
    application,
    respondent.token,
  );
  await request('GET', '/studio', 403, undefined, respondent.token);
  await request(
    'PATCH',
    `/review/applications/${account.id}`,
    403,
    { status: 'approved' },
    respondent.token,
  );
  const challenge = await request('POST', '/login', 202, {
    email: 'peninjau@arci.test',
    password: 'ContohArci2468',
  });
  const reviewer = await request('POST', '/auth/otp/verify', 200, {
    challengeId: challenge.challengeId,
    code: '123456',
  });
  await request(
    'PATCH',
    `/review/applications/${account.id}`,
    400,
    { status: 'rejected' },
    reviewer.token,
  );
  await request(
    'PATCH',
    `/review/applications/${account.id}`,
    200,
    { status: 'rejected', note: 'Periksa NIB.' },
    reviewer.token,
  );
  await request(
    'POST',
    '/surveyor/application',
    201,
    application,
    respondent.token,
  );
  await request(
    'PATCH',
    `/review/applications/${account.id}`,
    200,
    { status: 'approved' },
    reviewer.token,
  );
  await request(
    'PATCH',
    `/review/applications/${account.id}`,
    409,
    { status: 'approved' },
    reviewer.token,
  );
  const approved = await request(
    'GET',
    '/account',
    200,
    undefined,
    respondent.token,
  );
  assert.equal(approved.role, 'company');
  const poll = await request(
    'POST',
    '/studio',
    201,
    {
      title: 'Uji survei perusahaan',
      description: 'Contoh survei setelah persetujuan.',
      points: 20,
      category: 'Community',
      fields: [],
      questions: [
        {
          prompt: 'Pilih jawaban',
          type: 'choice',
          options: ['Pertama', 'Kedua'],
        },
      ],
    },
    respondent.token,
  );
  assert.equal(poll.publisher, 'Usaha Uji');
  await request(
    'POST',
    `/surveys/${poll.id}/responses`,
    403,
    { answers: ['Pertama'] },
    respondent.token,
  );
  await request(
    'POST',
    '/surveys/weekend/responses',
    201,
    { answers: ['Time outdoors'] },
    respondent.token,
  );
  await request(
    'POST',
    '/surveys/weekend/responses',
    200,
    { answers: ['A quiet day at home'] },
    respondent.token,
  );
  const activity = await request(
    'GET',
    '/activity',
    200,
    undefined,
    respondent.token,
  );
  assert.equal(activity.length, 1);
  assert.equal(activity[0].points, 60);
});
test('simulasi Google meminta OTP dan kelengkapan profil', async t => {
  const challenge = await request('POST', '/auth/google/demo', 202);
  const otp = { challengeId: challenge.challengeId, code: '000000' };
  for (let index = 0; index < 5; index++) {
    await request('POST', '/auth/otp/verify', 401, otp);
  }
  await request('POST', '/auth/otp/verify', 401, { ...otp, code: '123456' });
  const now = Date.now() + 61_000;
  const clock = t.mock.method(Date, 'now', () => now);
  try {
    await request('POST', '/auth/otp/resend', 202, {
      challengeId: challenge.challengeId,
    });
  } finally {
    clock.mock.restore();
  }
  const session = await request('POST', '/auth/otp/verify', 200, {
    ...otp,
    code: '123456',
  });
  assert.equal(session.account.profileComplete, false);
  assert.equal(session.account.role, 'respondent');
  await request(
    'POST',
    '/surveys/weekend/responses',
    403,
    { answers: ['Time outdoors'] },
    session.token,
  );
});
test('pendaftaran demo memakai kode dummy tanpa perlu layanan email', async () => {
  const challenge = await request('POST', '/register', 202, {
    name: 'Responden Contoh',
    email: 'responden-baru@example.com',
    password: 'ContohSandi2468',
  });
  assert.equal(challenge.demoCode, '123456');
  const session = await request('POST', '/auth/otp/verify', 200, {
    challengeId: challenge.challengeId,
    code: '123456',
  });
  assert.equal(session.account.email, 'responden-baru@example.com');
});
