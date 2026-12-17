import { z } from 'zod';
import { ApiError } from '../utils/api-error.js';

export function notFound(req, res) {
  res.status(404).json({ error: 'Alamat API tidak ditemukan.' });
}

export function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) {
    if (error.retryAfter) res.set('Retry-After', String(error.retryAfter));
    return res
      .status(error.status)
      .json({ error: error.message, retryAfter: error.retryAfter });
  }
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    return res
      .status(400)
      .json({ error: issue.message, field: issue.path.join('.') });
  }
  if (error.status === 413) {
    return res.status(413).json({ error: 'Ukuran permintaan terlalu besar.' });
  }
  if (error.status === 400 || error.status === 415) {
    return res
      .status(error.status)
      .json({ error: 'Format permintaan JSON tidak valid.' });
  }
  console.error(error);
  res.status(500).json({ error: 'Terjadi kesalahan. Coba lagi.' });
}
