import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { demoMode } from '../config/index.js';
import { findUserByEmail, findUserByGoogleSubject } from '../models/user.js';
import { ApiError } from '../utils/api-error.js';
import { digest, randomToken } from '../utils/crypto.js';
import { beginOtp } from './otp.js';

const id = process.env.ARCI_GOOGLE_CLIENT_ID?.trim();
const secret = process.env.ARCI_GOOGLE_CLIENT_SECRET?.trim();
const redirect = process.env.ARCI_GOOGLE_REDIRECT_URI?.trim();
const googleConfigured = Boolean(id && secret && redirect);
const keys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);
const flowLifetime = 5 * 60_000;
export const authOptions = {
  google: googleConfigured,
  demo: demoMode,
};
const flows = new Map();

export function startGoogle() {
  if (!googleConfigured) {
    throw new ApiError(503, 'Masuk dengan Google belum dikonfigurasi.');
  }
  const state = randomToken();
  const pollToken = randomToken();
  const nonce = randomToken();
  const verifier = randomToken();
  const now = Date.now();
  for (const [key, value] of flows) {
    if (value.expires <= now) {
      flows.delete(key);
    }
  }
  flows.set(digest(state), {
    pollHash: digest(pollToken),
    nonce,
    verifier,
    expires: now + flowLifetime,
    claimed: false,
  });
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: id,
    redirect_uri: redirect,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return { url: url.toString(), pollToken };
}
const googleEmail = z.email().max(254);
const tokenResult = z.object({ id_token: z.string() });

export async function googleCallback({ state, code }) {
  if (
    !googleConfigured ||
    typeof state !== 'string' ||
    !/^[a-f0-9]{64}$/.test(state)
  ) {
    return false;
  }
  const flow = flows.get(digest(state));
  if (!flow || flow.claimed || flow.expires <= Date.now()) {
    return false;
  }
  flow.claimed = true;
  try {
    if (typeof code !== 'string' || !code) {
      throw new ApiError(400, 'Masuk dengan Google dibatalkan.');
    }
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: id,
        client_secret: secret,
        redirect_uri: redirect,
        code,
        code_verifier: flow.verifier,
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      throw new ApiError(401, 'Kode Google tidak dapat diverifikasi.');
    }
    const { id_token } = tokenResult.parse(await response.json());
    const { payload } = await jwtVerify(id_token, keys, {
      audience: id,
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub'],
    });
    const email = googleEmail.parse(payload.email).toLowerCase();
    const subject = payload.sub;
    if (
      !subject ||
      payload.email_verified !== true ||
      payload.nonce !== flow.nonce ||
      (payload.azp && payload.azp !== id)
    ) {
      throw new ApiError(401, 'Identitas Google tidak dapat diverifikasi.');
    }
    const linked = await findUserByGoogleSubject(subject);
    const existing = await findUserByEmail(email);
    if (
      !linked &&
      existing?.googleSubject &&
      existing.googleSubject !== subject
    ) {
      throw new ApiError(
        409,
        'Alamat email ini sudah dikaitkan dengan akun Google lain.',
      );
    }
    const challenge = await beginOtp({
      email: linked?.email ?? email,
      accountId: linked?.id ?? existing?.id,
      signupName:
        typeof payload.name === 'string'
          ? payload.name.trim().slice(0, 80)
          : '',
      googleSubject: subject,
    });
    flow.result = challenge;
    return true;
  } catch (error) {
    const message =
      error instanceof ApiError
        ? error.message
        : 'Masuk dengan Google gagal. Coba lagi.';
    flow.result = { error: message };
    return false;
  }
}

export function pollGoogle(token) {
  const hash = digest(token);
  const entry = Array.from(flows).find(([, flow]) => flow.pollHash === hash);
  if (!entry) {
    throw new ApiError(400, 'Sesi Google sudah habis. Coba lagi.');
  }
  const [stateHash, flow] = entry;
  if (flow.expires <= Date.now()) {
    flows.delete(stateHash);
    throw new ApiError(400, 'Sesi Google sudah habis. Coba lagi.');
  }
  if (!flow.result) {
    return { status: 'pending' };
  }
  flows.delete(stateHash);
  if ('error' in flow.result) {
    throw new ApiError(400, flow.result.error);
  }
  return { status: 'ready', challenge: flow.result };
}

export async function demoGoogle() {
  if (!demoMode) {
    throw new ApiError(404, 'Simulasi Google hanya tersedia dalam mode demo.');
  }
  const email = 'google@arci.test';
  const account = await findUserByEmail(email);
  return beginOtp({
    email,
    accountId: account?.id,
    signupName: 'Dewi Contoh',
    googleSubject: 'demo-google-dewi',
  });
}
