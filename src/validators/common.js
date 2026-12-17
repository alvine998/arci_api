import { z } from 'zod';

export function text(max) {
  return z.string().trim().min(1, 'Kolom ini wajib diisi.').max(max);
}
