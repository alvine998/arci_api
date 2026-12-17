import { randomUUID } from 'node:crypto';
import { db } from '../database/index.js';
import { canReview } from '../config/index.js';
import { POLICY_VERSION } from '../config/policies.js';

export function findUserByEmail(email) {
  return db
    .prepare(
      'SELECT id, email, password, googleSubject FROM users WHERE email = ?',
    )
    .get(email);
}

export function findUserByGoogleSubject(subject) {
  return db
    .prepare('SELECT id, email FROM users WHERE googleSubject = ?')
    .get(subject);
}

export function addUser({
  id = randomUUID(),
  name,
  email,
  password = null,
  googleSubject = null,
  role = 'respondent',
  company = '',
  city = '',
  phone = '',
  gender = '',
  privacyVersion = '',
  termsVersion = '',
  consentedAt = null,
}) {
  return db
    .prepare(
      `INSERT INTO users
    (id, name, email, password, googleSubject, role, company, city, phone, gender, privacyVersion, termsVersion, consentedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO NOTHING RETURNING id`,
    )
    .get(
      id,
      name,
      email,
      password,
      googleSubject,
      role,
      company,
      city,
      phone,
      gender,
      privacyVersion,
      termsVersion,
      consentedAt,
    );
}

export function getAccount(id) {
  const row = db
    .prepare(
      `SELECT id, name, email, role, company, city, phone, gender,
    (phone <> '' AND gender <> '' AND consentedAt IS NOT NULL AND privacyVersion = ? AND termsVersion = ?) AS profileComplete
    FROM users WHERE id = ?`,
    )
    .get(POLICY_VERSION, POLICY_VERSION, id);
  if (!row) return;
  return {
    ...row,
    profileComplete: Boolean(row.profileComplete),
    canReview: canReview(row.email),
  };
}

export function completeProfile(id, { name, phone, gender }) {
  db.prepare(
    `UPDATE users SET name = ?, phone = ?, gender = ?, privacyVersion = ?, termsVersion = ?, consentedAt = ?
    WHERE id = ?`,
  ).run(
    name,
    phone,
    gender,
    POLICY_VERSION,
    POLICY_VERSION,
    new Date().toISOString(),
    id,
  );
  return getAccount(id);
}

export function updateProfile(id, { name, city }) {
  db.prepare('UPDATE users SET name = ?, city = ? WHERE id = ?').run(
    name,
    city,
    id,
  );
  return getAccount(id);
}

export function linkGoogle(id, subject) {
  return (
    db
      .prepare(
        `UPDATE OR IGNORE users SET googleSubject = ?
    WHERE id = ? AND (googleSubject IS NULL OR googleSubject = ?)`,
      )
      .run(subject, id, subject).changes === 1
  );
}
