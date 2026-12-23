import multer from 'multer';
import { r2 } from '../config/index.js';
import { ApiError } from '../utils/api-error.js';
import { allowedMimeTypes } from '../validators/upload.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: r2.maxFileSize,
    files: 1,
  },
  fileFilter(req, file, callback) {
    if (!allowedMimeTypes.has(file.mimetype)) {
      return callback(new ApiError(400, 'Format berkas tidak didukung.'));
    }
    callback(null, true);
  },
});

export const singleFileUpload = upload.single('file');
