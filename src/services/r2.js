import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { r2 } from '../config/index.js';
import { ApiError } from '../utils/api-error.js';

const mimeExtensions = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
};

let client;
let testClientOverride;

function getClient() {
  if (testClientOverride) return testClientOverride;
  if (!r2.configured) {
    throw new ApiError(503, 'Penyimpanan berkas belum dikonfigurasi.');
  }
  client ??= new S3Client({
    region: 'auto',
    endpoint: r2.endpoint,
    credentials: {
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
    },
  });
  return client;
}

export function setR2ClientForTest(mockClient) {
  testClientOverride = mockClient;
}

function extensionFor(originalName, mimeType) {
  const ext = extname(originalName || '').toLowerCase();
  if (/^\.[a-z0-9]{1,10}$/.test(ext)) return ext;
  return mimeExtensions[mimeType] ?? '';
}

function buildObjectKey(folder, originalName, mimeType) {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const ext = extensionFor(originalName, mimeType);
  return `${folder}/${year}/${month}/${randomUUID()}${ext}`;
}

export async function uploadToR2({
  buffer,
  originalName,
  mimeType,
  folder = 'uploads',
}) {
  const s3 = getClient();
  const bucket = r2.bucket;
  const publicUrl = r2.publicUrl;
  if (!bucket || !publicUrl) {
    throw new ApiError(503, 'Penyimpanan berkas belum dikonfigurasi.');
  }
  const key = buildObjectKey(folder, originalName, mimeType);
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  } catch (error) {
    console.error('R2 upload failed:', error);
    throw new ApiError(
      502,
      'Gagal mengunggah berkas ke penyimpanan. Coba lagi.',
    );
  }
  return {
    key,
    url: `${publicUrl}/${key}`,
    contentType: mimeType,
    size: buffer.length,
    originalName,
  };
}
