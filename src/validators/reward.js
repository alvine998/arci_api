import { z } from 'zod';
import { text } from './common.js';

export const rewardCategories = [
  'Voucher',
  'E-Wallet',
  'Pulsa',
  'Merchandise',
  'Donation',
];

export const ruleTypes = [
  'min_points',
  'min_surveys',
  'max_redemptions_per_day',
  'max_redemptions_per_reward',
  'cooldown_hours',
  'general',
];

const optionalHttpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine(value => {
    if (!value) return true;
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL gambar harus berupa tautan https:// yang valid.');

export const rewardCreate = z.object({
  title: text(100),
  description: text(600),
  category: z.enum(rewardCategories),
  pointsCost: z.number().int().min(1).max(1000000),
  stock: z.number().int().min(0).max(1000000).nullable().optional().default(null),
  imageUrl: optionalHttpsUrl.optional().default(''),
  active: z.boolean().optional().default(true),
});

export const rewardUpdate = z
  .object({
    title: text(100).optional(),
    description: text(600).optional(),
    category: z.enum(rewardCategories).optional(),
    pointsCost: z.number().int().min(1).max(1000000).optional(),
    stock: z.number().int().min(0).max(1000000).nullable().optional(),
    imageUrl: optionalHttpsUrl.optional(),
    active: z.boolean().optional(),
  })
  .refine(value => Object.keys(value).length > 0, {
    message: 'Sertakan minimal satu kolom untuk diperbarui.',
  });

export function validateRuleConsistency(ruleType, threshold) {
  if (ruleType === 'general' && threshold !== null) {
    return 'Aturan umum tidak memerlukan nilai batas.';
  }
  if (ruleType !== 'general' && threshold === null) {
    return 'Nilai batas wajib diisi untuk jenis aturan ini.';
  }
  return null;
}

export const ruleCreate = z
  .object({
    title: text(100),
    description: text(600),
    ruleType: z.enum(ruleTypes),
    threshold: z
      .number()
      .int()
      .min(1)
      .max(1000000)
      .nullable()
      .optional()
      .default(null),
    active: z.boolean().optional().default(true),
    sortOrder: z.number().int().min(0).max(9999).optional().default(0),
  })
  .superRefine((value, ctx) => {
    const message = validateRuleConsistency(value.ruleType, value.threshold);
    if (message) {
      ctx.addIssue({
        code: 'custom',
        path: ['threshold'],
        message,
      });
    }
  });

export const ruleUpdate = z
  .object({
    title: text(100).optional(),
    description: text(600).optional(),
    ruleType: z.enum(ruleTypes).optional(),
    threshold: z.number().int().min(1).max(1000000).nullable().optional(),
    active: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .refine(value => Object.keys(value).length > 0, {
    message: 'Sertakan minimal satu kolom untuk diperbarui.',
  });

export const redeemInput = z.object({
  note: z.string().trim().max(300).optional().default(''),
});

export const redemptionUpdate = z
  .object({
    status: z.enum(['fulfilled', 'rejected']),
    adminNote: z.string().trim().max(400).optional().default(''),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'rejected' && !value.adminNote) {
      ctx.addIssue({
        code: 'custom',
        path: ['adminNote'],
        message: 'Catatan alasan wajib diisi saat menolak penukaran.',
      });
    }
  });
