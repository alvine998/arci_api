import { z } from 'zod';
import { text } from './common.js';

export const submission = z
  .object({
    kind: z.enum(['individual', 'company']),
    fullName: text(100),
    company: z.string().trim().max(120).default(''),
    registrationNumber: z.string().trim().max(64).default(''),
    referenceUrl: z
      .url()
      .startsWith(
        'https://',
        'Gunakan tautan profil atau situs yang dimulai dengan https://.',
      )
      .max(300),
    purpose: text(600),
  })
  .superRefine((input, context) => {
    if (input.kind === 'company' && !input.company) {
      context.addIssue({
        code: 'custom',
        path: ['company'],
        message: 'Masukkan nama resmi perusahaan.',
      });
    }
    if (input.kind === 'company' && !input.registrationNumber) {
      context.addIssue({
        code: 'custom',
        path: ['registrationNumber'],
        message: 'Masukkan nomor registrasi usaha.',
      });
    }
  });
export const review = z
  .object({
    status: z.enum(['approved', 'rejected']),
    note: z.string().trim().max(400).default(''),
  })
  .refine(input => input.status !== 'rejected' || Boolean(input.note), {
    path: ['note'],
    message: 'Masukkan alasan penolakan.',
  });
