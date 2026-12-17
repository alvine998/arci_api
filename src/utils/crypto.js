import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
export const randomToken = () => randomBytes(32).toString('hex');
export const digest = value => createHash('sha256').update(value).digest('hex');

async function passwordKey(password, salt) {
  return deriveKey(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await passwordKey(password, salt);
  return `scrypt$${salt}$${key.toString('hex')}`;
}

export async function verifyPassword(password, hash) {
  const [, salt, expected] = (hash ?? '').split('$');
  const key = await passwordKey(password, salt || 'missing');
  return Boolean(
    expected && timingSafeEqual(key, Buffer.from(expected, 'hex')),
  );
}
