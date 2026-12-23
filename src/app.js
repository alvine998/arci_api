import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import { apiLimit } from './middleware/rate-limit.js';
import { trustedProxies, webOrigins } from './config/index.js';
import { privacyPolicy, termsOfUse } from './config/policies.js';
import { initializeData } from './database/seed.js';
import { handleError, notFound } from './middleware/errors.js';
import { trackActivity } from './middleware/activity-log.js';
import auth from './routers/auth.js';
import account from './routers/account.js';
import application from './routers/application.js';
import survey from './routers/survey.js';
import reward from './routers/reward.js';
import upload from './routers/upload.js';
import activityLog from './routers/activity-log.js';

z.config(z.locales.id());

export async function createApp() {
  await initializeData();
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  if (trustedProxies.length) app.set('trust proxy', trustedProxies);
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(
    cors({
      origin: webOrigins,
      exposedHeaders: ['RateLimit', 'RateLimit-Policy', 'Retry-After'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use(
    '/api',
    trackActivity,
    apiLimit,
    express.json({ limit: '128kb' }),
    auth,
    account,
    application,
    survey,
    reward,
    upload,
    activityLog,
  );
  for (const [path, policy] of [
    ['/privacy', privacyPolicy],
    ['/terms', termsOfUse],
  ]) {
    app.get(path, (req, res) => {
      res.send(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title>${
          policy.title
        } · Arci</title><style>body{font:1rem/1.6 system-ui;max-width:42rem;margin:3rem auto;padding:0 1.25rem}</style>
        <main><h1>${policy.title}</h1>${policy.paragraphs
        .map(p => `<p>${p}</p>`)
        .join('')}</main></html>`);
    });
  }
  app.use(notFound);
  app.use(handleError);
  return app;
}
