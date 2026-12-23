import { z } from 'zod';

const isoDateParam = z
  .string()
  .trim()
  .min(1)
  .refine(value => !Number.isNaN(Date.parse(value)), {
    message: 'Format tanggal tidak valid.',
  })
  .optional();

export const activityLogQuery = z.object({
  actorType: z.enum(['all', 'admin', 'user', 'anonymous']).default('all'),
  category: z
    .enum([
      'all',
      'auth',
      'account',
      'survey',
      'studio',
      'application',
      'reward',
      'redemption',
      'upload',
      'other',
    ])
    .default('all'),
  method: z
    .enum(['all', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
    .default('all'),
  outcome: z
    .enum(['all', 'success', 'client_error', 'server_error'])
    .default('all'),
  search: z.string().trim().max(120).optional().default(''),
  from: isoDateParam,
  to: isoDateParam,
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
