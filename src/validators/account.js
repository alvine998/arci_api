import { z } from 'zod';
import { text } from './common.js';

import { POLICY_VERSION } from '../config/policies.js';
export const genders = ['female', 'male', 'other', 'prefer_not_to_say'];
const phone = z
  .string()
  .trim()
  .max(30)
  .transform(value => {
    const compact = value.replace(/[\s()-]/g, '');
    return compact.startsWith('0') ? '+62' + compact.slice(1) : compact;
  })
  .refine(
    value => /^\+?[1-9]\d{7,14}$/.test(value),
    'Masukkan nomor ponsel yang valid, misalnya 081234567890.',
  )
  .transform(value => (value.startsWith('+') ? value : '+' + value));
export const onboarding = z.object({
  name: text(80),
  phone,
  gender: z.enum(genders),
  privacyAccepted: z.literal(
    true,
    'Setujui Kebijakan Privasi untuk melanjutkan.',
  ),
  termsAccepted: z.literal(
    true,
    'Setujui Syarat dan Ketentuan untuk melanjutkan.',
  ),
  policyVersion: z.literal(
    POLICY_VERSION,
    'Muat ulang aplikasi untuk melihat ketentuan terbaru.',
  ),
});

export const profile = z.object({
  name: text(80),
  city: z.string().trim().max(100),
});
