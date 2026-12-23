import { z } from 'zod';
import { text } from './common.js';
import {
  isKnownAdminRole,
  PERMISSIONS,
  USER_STATUSES,
} from '../config/rbac.js';
import { POLICY_VERSION } from '../config/policies.js';

export const genders = ['female', 'male'];
const normalizePhone = value => {
  const compact = value.replace(/[\s()-]/g, '');
  return compact.startsWith('0') ? '+62' + compact.slice(1) : compact;
};
const phone = z
  .string()
  .trim()
  .max(30)
  .transform(normalizePhone)
  .refine(
    value => /^\+?[1-9]\d{7,14}$/.test(value),
    'Masukkan nomor ponsel yang valid, misalnya 081234567890.',
  )
  .transform(value => (value.startsWith('+') ? value : '+' + value));

const optionalPhone = z
  .string()
  .trim()
  .max(30)
  .transform(value => (value ? normalizePhone(value) : ''))
  .refine(
    value => !value || /^\+?[1-9]\d{7,14}$/.test(value),
    'Masukkan nomor ponsel yang valid, misalnya 081234567890.',
  )
  .transform(value =>
    !value ? '' : value.startsWith('+') ? value : '+' + value,
  );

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

export const adminUsersQuery = z.object({
  role: z
    .enum(['all', 'respondent', 'individual', 'company', 'admin'])
    .default('all'),
  adminRole: z.string().trim().max(40).default('all'),
  status: z.enum(['all', ...USER_STATUSES]).default('all'),
  profileStatus: z.enum(['all', 'complete', 'incomplete']).default('all'),
  applicationStatus: z
    .enum(['all', 'none', 'pending', 'approved', 'rejected'])
    .default('all'),
  search: z.string().trim().max(120).optional().default(''),
  sortBy: z
    .enum(['recent', 'name', 'points', 'surveys', 'activity'])
    .default('recent'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const adminCreateUserSchema = z
  .object({
    name: text(80),
    email: z.email('Masukkan alamat email yang valid.').max(254).toLowerCase(),
    password: z
      .string()
      .min(8, 'Gunakan kata sandi minimal 8 karakter.')
      .max(128),
    role: z.enum(['respondent', 'individual', 'company']).default('respondent'),
    adminRole: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .default('none')
      .refine(isKnownAdminRole, 'Peran RBAC tidak ditemukan.'),
    status: z.enum(USER_STATUSES).default('active'),
    company: z.string().trim().max(120).optional().default(''),
    city: z.string().trim().max(100).optional().default(''),
    phone: optionalPhone.optional().default(''),
    gender: z.enum(['', ...genders]).optional().default(''),
    markProfileComplete: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.markProfileComplete) {
      if (!data.phone) {
        ctx.addIssue({
          code: 'custom',
          path: ['phone'],
          message:
            'Nomor ponsel wajib diisi jika profil ditandai lengkap.',
        });
      }
      if (!data.gender) {
        ctx.addIssue({
          code: 'custom',
          path: ['gender'],
          message:
            'Jenis kelamin wajib dipilih jika profil ditandai lengkap.',
        });
      }
    }
  });

export const adminUpdateUserSchema = z.object({
  name: text(80).optional(),
  email: z
    .email('Masukkan alamat email yang valid.')
    .max(254)
    .toLowerCase()
    .optional(),
  password: z
    .string()
    .min(8, 'Gunakan kata sandi minimal 8 karakter.')
    .max(128)
    .optional(),
  role: z.enum(['respondent', 'individual', 'company']).optional(),
  adminRole: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .refine(isKnownAdminRole, 'Peran RBAC tidak ditemukan.')
    .optional(),
  status: z.enum(USER_STATUSES).optional(),
  company: z.string().trim().max(120).optional(),
  city: z.string().trim().max(100).optional(),
  phone: optionalPhone.optional(),
  gender: z.enum(['', ...genders]).optional(),
  markProfileComplete: z.boolean().optional(),
});

const rbacPermissionEnum = z.enum(PERMISSIONS);

export const adminCreateRbacRoleSchema = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z][a-z0-9_]{1,39}$/,
      'ID peran harus diawali huruf kecil dan hanya berisi huruf kecil, angka, atau _ (2–40 karakter).',
    ),
  label: text(80),
  description: z.string().trim().max(400).optional().default(''),
  level: z.coerce.number().int().min(0).max(99).default(1),
  permissions: z.array(rbacPermissionEnum).default([]),
});

export const adminUpdateRbacRoleSchema = z.object({
  label: text(80).optional(),
  description: z.string().trim().max(400).optional(),
  level: z.coerce.number().int().min(0).max(99).optional(),
  permissions: z.array(rbacPermissionEnum).optional(),
});
