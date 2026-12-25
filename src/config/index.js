import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { z } from 'zod';

if (process.env.NODE_ENV !== 'test' && existsSync('.env')) loadEnvFile();
const env = process.env;
export const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .parse(env.PORT ?? 4000);
export const host = env.ARCI_HOST || '127.0.0.1';
export const webOrigins = (
  env.ARCI_WEB_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000'
)
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

const requestsPerMinute = z.coerce.number().int().positive();
export const limits = {
  api: requestsPerMinute.parse(env.ARCI_RATE_API ?? 180),
  auth: requestsPerMinute.parse(env.ARCI_RATE_AUTH ?? 30),
  writes: requestsPerMinute.parse(env.ARCI_RATE_WRITES ?? 30),
};
export const trustedProxies = (env.ARCI_TRUSTED_PROXIES ?? '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);

const flag = z.enum(['0', '1']);
export const demoMode =
  flag.parse(env.ARCI_DEMO ?? (env.NODE_ENV === 'production' ? '0' : '1')) ===
  '1';
if (demoMode && env.NODE_ENV === 'production') {
  throw new Error('Disable ARCI_DEMO in production.');
}
export const seedCatalog =
  flag.parse(env.ARCI_SEED ?? (demoMode ? '1' : '0')) === '1';
export const database = {
  host: env.ARCI_DB_HOST || '127.0.0.1',
  port: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(env.ARCI_DB_PORT ?? 3306),
  name: env.ARCI_DB_NAME || (demoMode ? 'arci_demo' : 'arci'),
  user: env.ARCI_DB_USER || 'root',
  password: env.ARCI_DB_PASSWORD ?? '',
};
export const demoPassword = 'ContohArci2468';
export const demoCode = '123456';
export const demoReviewer = 'peninjau@arci.test';
const reviewers = new Set(
  (env.ARCI_REVIEWER_EMAILS ?? '')
    .split(',')
    .map(email => email.trim().toLowerCase())
    .filter(Boolean),
);
if (demoMode) reviewers.add(demoReviewer);
export const canReview = email => reviewers.has(email);

export const resend = {
  apiKey: env.ARCI_RESEND_API_KEY?.trim() || env.RESEND_API_KEY?.trim(),
  from: env.ARCI_RESEND_FROM?.trim() || env.ARCI_OTP_FROM?.trim(),
};
resend.configured = Boolean(resend.apiKey && resend.from);

const r2AccountId = env.ARCI_R2_ACCOUNT_ID?.trim() || '';
const r2Endpoint =
  env.ARCI_R2_ENDPOINT?.trim() ||
  (r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : '');
const r2PublicUrl = (env.ARCI_R2_PUBLIC_URL?.trim() || '').replace(/\/+$/, '');
export const r2 = {
  endpoint: r2Endpoint,
  accessKeyId: env.ARCI_R2_ACCESS_KEY_ID?.trim() || '',
  secretAccessKey: env.ARCI_R2_SECRET_ACCESS_KEY?.trim() || '',
  bucket: env.ARCI_R2_BUCKET?.trim() || '',
  publicUrl: r2PublicUrl,
  maxFileSize: z.coerce
    .number()
    .int()
    .positive()
    .parse(env.ARCI_UPLOAD_MAX_BYTES ?? 10 * 1024 * 1024),
};
r2.configured = Boolean(
  r2.endpoint &&
    r2.accessKeyId &&
    r2.secretAccessKey &&
    r2.bucket &&
    r2.publicUrl,
);
