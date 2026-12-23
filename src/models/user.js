import { randomUUID } from 'node:crypto';
import { isUniqueError, tx, User } from '../database/index.js';
import { canReview } from '../config/index.js';
import { POLICY_VERSION } from '../config/policies.js';

export async function findUserByEmail(email) {
  const row = await User.findOne({
    where: { email: email.toLowerCase() },
    attributes: ['id', 'email', 'password', 'googleSubject'],
    ...tx(),
    raw: true,
  });
  return row ?? undefined;
}

export async function findUserByGoogleSubject(subject) {
  const row = await User.findOne({
    where: { googleSubject: subject },
    attributes: ['id', 'email'],
    ...tx(),
    raw: true,
  });
  return row ?? undefined;
}

export async function addUser({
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
  try {
    const created = await User.create(
      {
        id,
        name,
        email: email.toLowerCase(),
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
      },
      tx(),
    );
    return { id: created.id };
  } catch (error) {
    if (isUniqueError(error)) return undefined;
    throw error;
  }
}

export async function getAccount(id) {
  const row = await User.findByPk(id, { ...tx(), raw: true });
  if (!row) return;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    company: row.company,
    city: row.city,
    phone: row.phone,
    gender: row.gender,
    profileComplete: Boolean(
      row.phone &&
        row.gender &&
        row.consentedAt &&
        row.privacyVersion === POLICY_VERSION &&
        row.termsVersion === POLICY_VERSION,
    ),
    canReview: canReview(row.email),
  };
}

export async function completeProfile(id, { name, phone, gender }) {
  await User.update(
    {
      name,
      phone,
      gender,
      privacyVersion: POLICY_VERSION,
      termsVersion: POLICY_VERSION,
      consentedAt: new Date().toISOString(),
    },
    { where: { id }, ...tx() },
  );
  return getAccount(id);
}

export async function updateProfile(id, { name, city }) {
  await User.update({ name, city }, { where: { id }, ...tx() });
  return getAccount(id);
}

export async function linkGoogle(id, subject) {
  try {
    const user = await User.findOne({
      where: { id },
      attributes: ['googleSubject'],
      ...tx(),
      raw: true,
    });
    if (!user) return false;
    if (user.googleSubject === subject) return true;
    if (user.googleSubject !== null) return false;
    const [affected] = await User.update(
      { googleSubject: subject },
      { where: { id, googleSubject: null }, ...tx() },
    );
    return affected === 1;
  } catch (error) {
    if (isUniqueError(error)) return false;
    throw error;
  }
}
