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
export const databasePath =
  env.ARCI_DATABASE ||
  (demoMode ? 'data/arci-demo.sqlite' : 'data/arci.sqlite');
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
