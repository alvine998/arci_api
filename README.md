# Arci API

Express 5 backend for the React Native and web clients in `../arci_app`. It implements the app's existing JSON contract and Indonesian error messages. Data is stored in MySQL 8+ using Sequelize and the `mysql2` driver.

## Run locally

Ensure MySQL is running, create a database (for example `CREATE DATABASE arci_demo CHARACTER SET utf8mb4;`), then from `arci_api` run:

```sh
npm ci
cp .env.example .env   # set ARCI_DB_USER / ARCI_DB_PASSWORD and ARCI_DB_NAME
npm start
```

The API listens at [http://127.0.0.1:4000/api](http://127.0.0.1:4000/api/health). Run `npm run dev` for automatic restarts and `npm test` for isolated HTTP tests. Each test file creates and drops its own `arci_test_*` MySQL database, so the MySQL user needs `CREATE` and `DROP` privileges for test runs.

```sh
curl http://127.0.0.1:4000/api/health
curl http://127.0.0.1:4000/api/surveys
curl -X POST http://127.0.0.1:4000/api/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"responden@arci.test","password":"ContohArci2468"}'
```

Use the returned `challengeId` with `POST /api/auth/otp/verify` and send `{"challengeId":"<id>","code":"123456"}`. The response contains `token` and `account`. Protected routes accept `Authorization: Bearer <token>`.

### Demo accounts

Local development defaults to demo mode. Use the password `ContohArci2468` and OTP `123456`. **Keep demo mode private.** The OTP is public and the server returns it in the challenge.

| Email | Access |
| --- | --- |
| responden@arci.test | Respondent with 125 points |
| individu@arci.test | Individual survey creator |
| perusahaan@arci.test | Company creator with sample responses |
| pemohon@arci.test | Pending creator application |
| peninjau@arci.test | Application reviewer |

## Connect arci_app

The frontend already appends `/api`. Set only the origin, without a trailing slash. Its existing Bun server on port 3000 remains independent.

| Client | Configuration |
| --- | --- |
| Standalone Android | In **Masuk → Pengaturan server**, use `http://10.0.2.2:4000` for the emulator. For USB use `adb reverse tcp:4000 tcp:4000` and `http://localhost:4000`. |
| Native development | In `arci_app/app/platform.ts`, set `hostedApiOrigin` to `http://127.0.0.1:4000` for the iOS simulator or `http://10.0.2.2:4000` for the Android emulator. |
| Physical device on Wi-Fi | Start with `ARCI_HOST=0.0.0.0 npm start` on a trusted network and use `http://<computer-lan-ip>:4000`. |
| Web | For local development, set `apiOrigin` in `arci_app/app/platform.web.ts` to `http://127.0.0.1:4000` and restart the Bun web build. Alternatively, keep the same-origin setting and proxy `/api/*` to Express, preserving the path. |

The default browser allowlist includes `http://localhost:3000` and `http://127.0.0.1:3000`. Configure additional origins in `ARCI_WEB_ORIGINS` as a comma-separated list. Sign in again when switching from the Bun API.

## Routes

Paths below are relative to `/api`. JSON errors contain `error` and may include a validation `field`. The policy pages are served at `/privacy` and `/terms`.

| Access | Method and path |
| --- | --- |
| Public | `GET /health`, `GET /surveys`, `GET /rewards`, `GET /reward-rules`, `GET /auth/options` |
| Password and OTP | `POST /register`, `POST /login`, `POST /auth/otp/verify`, `POST /auth/otp/resend`, `POST /logout` |
| Google | `POST /auth/google/start`, `GET /auth/google/callback`, `POST /auth/google/status`, `POST /auth/google/demo` (demo only) |
| Signed in | `GET /account`, `PUT /account/onboarding`, `POST /uploads` |
| Completed profile | `PATCH /account`, `GET /activity`, `POST /surveys/:id/responses`, `GET /rewards/redemptions`, `POST /rewards/:id/redeem`, `GET /surveyor/application`, `POST /surveyor/application` |
| Reviewer / Admin | `GET /review/applications`, `PATCH /review/applications/:userId`, `GET /admin/rbac`, `POST /admin/rbac/roles`, `PATCH/DELETE /admin/rbac/roles/:id`, `GET/POST /admin/users`, `GET/PATCH/DELETE /admin/users/:id`, `GET /admin/activity-logs`, `GET/POST /admin/rewards`, `PATCH/DELETE /admin/rewards/:id`, `GET/POST /admin/reward-rules`, `PATCH/DELETE /admin/reward-rules/:id`, `GET /admin/redemptions`, `PATCH /admin/redemptions/:id` |
| Approved creator | `GET /studio`, `POST /studio`, `GET /studio/:id`, `PATCH /studio/:id` |

For onboarding, send `name`, `phone`, `gender`, `privacyAccepted: true`, `termsAccepted: true` and `policyVersion: "1"`. For a survey response, send `answers` in question order, optional `share` fields, and an optional `city`. Use the original choice values from `options` even if the UI displays `optionLabels`. The first successful submission earns points and returns HTTP 201. Retries return the original activity with HTTP 200. Only explicitly shared profile fields appear in results.

## Rate limits

Each limit uses a 60-second window. Configure positive integer values in `.env` and restart the API.

| Setting | Default | Scope |
| --- | ---: | --- |
| `ARCI_RATE_API` | 180 | All requests under `/api` per client IP, except health checks and CORS preflight |
| `ARCI_RATE_AUTH` | 30 | Login, registration, OTP verification and resend, Google start and demo combined per IP |
| `ARCI_RATE_WRITES` | 30 | Profile, survey, Studio, application and review writes combined per authenticated account across devices |

Limits apply together. Google status polling uses only the general IP quota. The existing email cooldown and hourly delivery cap also apply. HTTP 429 responses include an Indonesian `error`, a numeric `retryAfter` and a matching `Retry-After` header in seconds. Clients can read `RateLimit` and `RateLimit-Policy` for the applicable request quotas.

Counters live in memory and reset on restart. By default Express uses the socket address. Behind a reverse proxy, set `ARCI_TRUSTED_PROXIES` to the comma-separated IPs or CIDRs of trusted proxies that maintain the `X-Forwarded-For` chain. Otherwise all clients behind the proxy share one IP quota.

## Data and live authentication

- Sequelize creates the MySQL schema on startup (`sync()` without dropping tables). Default database names are `arci_demo` and `arci`; configure the connection with `ARCI_DB_HOST`, `ARCI_DB_PORT`, `ARCI_DB_NAME`, `ARCI_DB_USER` and `ARCI_DB_PASSWORD`. Each database is restricted to its initial mode. Existing app data stays untouched.
- Demo mode inserts the sample accounts and example company survey once. `ARCI_SEED` controls the four public sample surveys and defaults to the demo setting. Turning off seeding leaves existing records in place.
- For real accounts set `ARCI_DEMO=0`, configure Resend as described below and list reviewer addresses in `ARCI_REVIEWER_EMAILS`. Production mode rejects demo authentication.
- Google sign-in requires `ARCI_GOOGLE_CLIENT_ID`, `ARCI_GOOGLE_CLIENT_SECRET` and a registered `ARCI_GOOGLE_REDIRECT_URI` ending in `/api/auth/google/callback`. When configured, it works in both live and demo modes alongside the existing demo accounts and `POST /api/auth/google/demo`.
- File and image uploads (`POST /api/uploads`) accept `multipart/form-data` with a `file` field and optional `folder` field (default `uploads`), store objects in Cloudflare R2, and return `{ key, url, contentType, size, originalName }`. Configure `ARCI_R2_ACCOUNT_ID` (or `ARCI_R2_ENDPOINT`), `ARCI_R2_ACCESS_KEY_ID`, `ARCI_R2_SECRET_ACCESS_KEY`, `ARCI_R2_BUCKET`, and `ARCI_R2_PUBLIC_URL`. Optional `ARCI_UPLOAD_MAX_BYTES` defaults to 10 MB.
- Session tokens are stored as hashes and expire after 30 days. OTP codes expire after 10 minutes with five attempts, a one-minute resend delay and up to five deliveries per address per hour. Pending challenges, Google flows and rate limits are process-local. Run a single API instance and request a new code after a restart.
- When changing client policy text, version or survey enums, update the corresponding files under `src/config` and `src/validators`.

## Email delivery with Resend

Set `ARCI_DEMO=0` and supply these server-side settings in `.env` or the deployment environment. Restart the API after changing them.

| Variable | Value |
| --- | --- |
| `ARCI_RESEND_API_KEY` | Resend API key with sending access. Defaults to `RESEND_API_KEY` if unset. |
| `ARCI_RESEND_FROM` | Sender on a verified domain, for example `Arci <noreply@example.com>`. Defaults to the existing `ARCI_OTP_FROM` if unset. |

The API uses [Resend's email endpoint](https://resend.com/docs/api-reference/emails/send-email) for registration, login, Google sign-in and OTP resends. If Resend is unavailable or unconfigured, registration, login and OTP resend return HTTP 503. Google sign-in reports the error through its existing polling flow. A failed resend leaves the previous code's expiry and attempt limit unchanged. The delivery cooldown still applies after a send attempt.

Applicants and reward recipients receive email when a request is submitted and when it is approved, fulfilled or rejected. These notifications run after the database commit. Failures are logged without recipient details and are not retried. Demo mode sends no emails.

## Docker Compose

```sh
docker compose up -d --build
docker compose down
```

Compose runs only the API container and connects to your external MySQL server — no database container is started. Set `ARCI_DB_HOST`, `ARCI_DB_PORT`, `ARCI_DB_NAME`, `ARCI_DB_USER` and `ARCI_DB_PASSWORD` in `.env`; the Compose default host is `host.docker.internal` for a MySQL server on the Docker host (grant the user access from the container's IP, not only `localhost`). It publishes port 4081 on loopback (`http://127.0.0.1:4081/api`), mapped to container port 4000; override the published port with `PORT`. Compose defaults to development mode. For production set `NODE_ENV=production` and `ARCI_DEMO=0`, configure Resend, use strong database passwords and use HTTPS at your reverse proxy.
