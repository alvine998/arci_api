import { z } from 'zod';

export const allowedMimeTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export const uploadMeta = z.object({
  folder: z.preprocess(
    value => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z
      .string()
      .trim()
      .regex(
        /^[a-zA-Z0-9_-]{1,40}$/,
        'Nama folder hanya boleh berisi huruf, angka, tanda hubung, atau garis bawah.',
      )
      .optional()
      .default('uploads'),
  ),
});
