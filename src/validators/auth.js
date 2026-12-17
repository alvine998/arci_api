import { z } from 'zod';
import { text } from './common.js';

export const credentials = z.object({
  email: z.email('Masukkan alamat email yang valid.').max(254).toLowerCase(),
  password: z
    .string()
    .min(8, 'Gunakan kata sandi minimal 8 karakter.')
    .max(128),
});
export const signup = credentials.extend({ name: text(80) });
export const challengeId = z.string().regex(/^[a-f0-9]{64}$/);

export const otpRequest = z.object({ challengeId });
export const otpVerification = otpRequest.extend({
  code: z.string().regex(/^\d{6}$/, 'Masukkan 6 digit kode OTP.'),
});
export const googlePoll = z.object({ pollToken: challengeId });
