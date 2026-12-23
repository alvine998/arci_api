import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import nodemailer from 'nodemailer';
import { demoCode, demoMode } from '../config/index.js';
import { addUser, getAccount, linkGoogle } from '../models/user.js';
import { saveSession } from '../models/session.js';
import { transaction } from '../database/index.js';
import { ApiError } from '../utils/api-error.js';
import { digest, randomToken } from '../utils/crypto.js';

const tenMinutes = 10 * 60_000;
const resendDelay = 60_000;
const hour = 60 * 60_000;
const otpSecret =
  process.env.ARCI_OTP_SECRET || randomBytes(32).toString('hex');
const smtpAddress =
  !demoMode && process.env.ARCI_SMTP_URL && new URL(process.env.ARCI_SMTP_URL);
if (smtpAddress && !['smtp:', 'smtps:'].includes(smtpAddress.protocol)) {
  throw new Error('ARCI_SMTP_URL harus menggunakan smtp:// atau smtps://.');
}
const smtp =
  smtpAddress && process.env.ARCI_OTP_FROM
    ? nodemailer.createTransport({
        host: smtpAddress.hostname,
        port: Number(
          smtpAddress.port || (smtpAddress.protocol === 'smtps:' ? 465 : 587),
        ),
        secure: smtpAddress.protocol === 'smtps:',
        requireTLS:
          smtpAddress.protocol === 'smtp:' &&
          !['localhost', '127.0.0.1', '[::1]'].includes(smtpAddress.hostname),
        auth: smtpAddress.username
          ? {
              user: decodeURIComponent(smtpAddress.username),
              pass: decodeURIComponent(smtpAddress.password),
            }
          : undefined,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 12_000,
      })
    : null;
const challenges = new Map();
const deliveries = new Map();

function otpDigest(id, code) {
  return createHmac('sha256', otpSecret).update(`${id}:${code}`).digest('hex');
}

async function sendCode(email, code) {
  if (demoMode) {
    return;
  }
  if (!smtp) {
    throw new ApiError(
      503,
      'Pengiriman OTP melalui email belum dikonfigurasi.',
    );
  }
  try {
    await smtp.sendMail({
      from: process.env.ARCI_OTP_FROM,
      to: email,
      subject: 'Kode masuk Arci',
      text: `Kode OTP Arci Anda ${code}. Kode berlaku selama 10 menit. Abaikan pesan ini jika Anda tidak meminta kode.`,
    });
  } catch {
    throw new ApiError(
      503,
      'Kode OTP gagal dikirim. Coba lagi dalam satu menit.',
    );
  }
}

function reserveDelivery(id, target, code) {
  const now = Date.now();
  for (const [email, timestamps] of deliveries) {
    const recent = timestamps.filter(timestamp => timestamp > now - hour);
    if (recent.length) {
      deliveries.set(email, recent);
    } else {
      deliveries.delete(email);
    }
  }
  const recent = deliveries.get(target.email) ?? [];
  const latest = recent[recent.length - 1];
  const nextDelivery = Math.max(
    recent.length >= 5 ? recent[0] + hour : 0,
    latest === undefined ? 0 : latest + resendDelay,
  );
  if (nextDelivery > now) {
    const seconds = Math.ceil((nextDelivery - now) / 1000);
    throw new ApiError(
      429,
      `Tunggu ${seconds} detik untuk meminta kode baru. Maksimal lima pengiriman per jam.`,
      seconds,
    );
  }
  deliveries.set(target.email, [...recent, now]);
  for (const [key, entry] of challenges) {
    if (entry.expires <= now - hour || entry.target.email === target.email) {
      challenges.delete(key);
    }
  }
  challenges.set(id, {
    target,
    codeHash: otpDigest(id, code),
    expires: now + tenMinutes,
    attempts: 5,
  });
}

async function deliver(id, target) {
  if (!demoMode && !smtp) {
    throw new ApiError(
      503,
      'Pengiriman OTP melalui email belum dikonfigurasi.',
    );
  }
  const code = demoMode
    ? demoCode
    : String(randomInt(0, 1_000_000)).padStart(6, '0');
  reserveDelivery(id, target, code);
  await sendCode(target.email, code);
  const [local, domain] = target.email.split('@');
  return {
    challengeId: id,
    emailHint: `${local.slice(0, 2)}•••@${domain}`,
    resendAfter: resendDelay / 1000,
    ...(demoMode ? { demoCode } : {}),
  };
}

export function beginOtp(target) {
  return deliver(randomToken(), target);
}

export function resendOtp(id) {
  const previous = challenges.get(id);
  if (!previous || previous.expires <= Date.now() - hour) {
    throw new ApiError(
      410,
      'Sesi verifikasi habis. Masuk kembali untuk meminta kode baru.',
    );
  }
  return deliver(id, previous.target);
}

async function consumeOtp(id, code) {
  const pending = challenges.get(id);
  if (!pending || pending.expires <= Date.now() || pending.attempts <= 0) {
    return null;
  }
  if (
    !timingSafeEqual(
      Buffer.from(pending.codeHash, 'hex'),
      Buffer.from(otpDigest(id, code), 'hex'),
    )
  ) {
    pending.attempts -= 1;
    return null;
  }
  challenges.delete(id);
  return transaction(() => createSession(pending.target));
}

async function createSession(target) {
  let accountId = target.accountId;
  if (!accountId) {
    const added = await addUser({
      email: target.email,
      name: target.signupName ?? '',
      password: target.signupPassword,
      googleSubject: target.googleSubject ?? null,
    });
    accountId = added?.id;
  } else if (
    target.googleSubject &&
    !(await linkGoogle(accountId, target.googleSubject))
  ) {
    return null;
  }
  const account = accountId && (await getAccount(accountId));
  if (!account) {
    return null;
  }
  if (account.status === 'suspended') {
    throw new ApiError(403, 'Akun Anda sedang dinonaktifkan oleh admin.');
  }
  const token = randomToken();
  await saveSession(digest(token), {
    userId: account.id,
    expires: Date.now() + 30 * 24 * hour,
  });
  return { token, account };
}

export async function verifyOtp(id, code) {
  const session = await consumeOtp(id, code);
  if (!session) {
    throw new ApiError(
      401,
      'Kode OTP salah atau sudah tidak berlaku. Periksa kode atau minta kode baru.',
    );
  }
  return session;
}
