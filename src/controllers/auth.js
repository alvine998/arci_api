import { findUserByEmail, getAccount } from '../models/user.js';
import { accountFromSession, revokeSession } from '../models/session.js';
import { tokenHash } from '../middleware/access.js';
import { beginOtp, resendOtp, verifyOtp } from '../services/otp.js';
import {
  authOptions,
  demoGoogle,
  googleCallback,
  pollGoogle,
  startGoogle,
} from '../services/google.js';
import { ApiError } from '../utils/api-error.js';
import { hashPassword, verifyPassword } from '../utils/crypto.js';
import * as schema from '../validators/auth.js';

export function options(req, res) {
  res.json(authOptions);
}

export async function register(req, res) {
  const { name, email, password } = schema.signup.parse(req.body);
  res.locals.activityMeta = { email };
  if (await findUserByEmail(email)) {
    throw new ApiError(409, 'Alamat email ini sudah terdaftar.');
  }
  const challenge = await beginOtp({
    email,
    signupName: name,
    signupPassword: await hashPassword(password),
  });
  res.status(202).json(challenge);
}

export async function login(req, res) {
  const { email, password } = schema.credentials.parse(req.body);
  res.locals.activityMeta = { email };
  const user = await findUserByEmail(email);
  if (!(await verifyPassword(password, user?.password))) {
    throw new ApiError(
      401,
      'Periksa alamat email dan kata sandi Anda, lalu coba lagi.',
    );
  }
  if (user.status === 'suspended') {
    throw new ApiError(403, 'Akun Anda sedang dinonaktifkan oleh admin.');
  }
  res.locals.activityActor = await getAccount(user.id);
  res.status(202).json(await beginOtp({ email, accountId: user.id }));
}

export async function logout(req, res) {
  const hash = tokenHash(req);
  if (hash) {
    res.locals.activityActor = await accountFromSession(hash);
    await revokeSession(hash);
  }
  res.json({ ok: true });
}

export async function verify(req, res) {
  const { challengeId, code } = schema.otpVerification.parse(req.body);
  const session = await verifyOtp(challengeId, code);
  res.locals.activityActor = session.account;
  res.json(session);
}

export async function resend(req, res) {
  const { challengeId } = schema.otpRequest.parse(req.body);
  res.status(202).json(await resendOtp(challengeId));
}

export async function demo(req, res) {
  res.status(202).json(await demoGoogle());
}

export function start(req, res) {
  res.json(startGoogle());
}

export function status(req, res) {
  const { pollToken } = schema.googlePoll.parse(req.body);
  res.json(pollGoogle(pollToken));
}

export async function callback(req, res) {
  const accepted = await googleCallback(req.query);
  const title = accepted
    ? 'Verifikasi Google selesai'
    : 'Masuk dengan Google gagal';
  const detail = accepted
    ? 'Kembali ke Arci dan masukkan kode OTP yang dikirim ke email Anda.'
    : 'Kembali ke Arci untuk mencoba lagi.';
  res
    .set('Referrer-Policy', 'no-referrer')
    .status(accepted ? 200 : 400)
    .send(
      `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title><h1>${title}</h1><p>${detail}</p></html>`,
    );
}
