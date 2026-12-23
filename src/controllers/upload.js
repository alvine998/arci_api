import { uploadToR2 } from '../services/r2.js';
import { ApiError } from '../utils/api-error.js';
import { uploadMeta } from '../validators/upload.js';

export async function create(req, res) {
  const { folder } = uploadMeta.parse(req.body ?? {});
  if (!req.file) {
    throw new ApiError(400, 'Berkas wajib dilampirkan.');
  }
  const uploaded = await uploadToR2({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    folder,
  });
  res.locals.activityMeta = {
    key: uploaded.key,
    folder,
    contentType: uploaded.contentType,
    size: uploaded.size,
    originalName: uploaded.originalName,
  };
  res.status(201).json(uploaded);
}
