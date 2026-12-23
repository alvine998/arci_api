import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.ARCI_R2_ACCOUNT_ID = 'test-account';
process.env.ARCI_R2_ACCESS_KEY_ID = 'test-key';
process.env.ARCI_R2_SECRET_ACCESS_KEY = 'test-secret';
process.env.ARCI_R2_BUCKET = 'arci-uploads';
process.env.ARCI_R2_PUBLIC_URL = 'https://cdn.arci.test/';
process.env.ARCI_UPLOAD_MAX_BYTES = '1024';

const { base, login } = await import('./support.js');
const { setR2ClientForTest } = await import('../src/services/r2.js');

const { token } = await login('responden');

async function postUpload(formData, authToken) {
  const response = await fetch(`${base}/api/uploads`, {
    method: 'POST',
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    body: formData,
  });
  return { status: response.status, data: await response.json() };
}

test('unggah berkas memerlukan autentikasi dan memvalidasi berkas', async () => {
  const unauthForm = new FormData();
  unauthForm.append(
    'file',
    new Blob(['hello'], { type: 'text/plain' }),
    'hello.txt',
  );
  const unauth = await postUpload(unauthForm);
  assert.equal(unauth.status, 401);

  const empty = await postUpload(new FormData(), token);
  assert.equal(empty.status, 400);

  const unsupportedForm = new FormData();
  unsupportedForm.append(
    'file',
    new Blob(['#!/bin/sh'], { type: 'application/x-sh' }),
    'script.sh',
  );
  const unsupported = await postUpload(unsupportedForm, token);
  assert.equal(unsupported.status, 400);

  const oversizedForm = new FormData();
  oversizedForm.append(
    'file',
    new Blob([Buffer.alloc(2048, 1)], { type: 'image/png' }),
    'large.png',
  );
  const oversized = await postUpload(oversizedForm, token);
  assert.equal(oversized.status, 413);

  const badFolderForm = new FormData();
  badFolderForm.append('folder', '../secret');
  badFolderForm.append(
    'file',
    new Blob(['ok'], { type: 'image/png' }),
    'photo.png',
  );
  const badFolder = await postUpload(badFolderForm, token);
  assert.equal(badFolder.status, 400);
});

test('unggah gambar dan berkas ke Cloudflare R2 mengembalikan URL publik', async () => {
  const sentCommands = [];
  setR2ClientForTest({
    async send(command) {
      sentCommands.push(command);
      return {};
    },
  });

  try {
    const payload = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    const form = new FormData();
    form.append('folder', 'avatars');
    form.append('file', new Blob([payload], { type: 'image/png' }), 'foto.PNG');

    const { status, data } = await postUpload(form, token);
    assert.equal(status, 201);
    assert.match(data.key, /^avatars\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/);
    assert.equal(data.url, `https://cdn.arci.test/${data.key}`);
    assert.equal(data.contentType, 'image/png');
    assert.equal(data.size, payload.length);
    assert.equal(data.originalName, 'foto.PNG');

    const pdfPayload = Buffer.from('%PDF-1.4\n');
    const pdfForm = new FormData();
    pdfForm.append(
      'file',
      new Blob([pdfPayload], { type: 'application/pdf' }),
      'dokumen',
    );
    const pdfResult = await postUpload(pdfForm, token);
    assert.equal(pdfResult.status, 201);
    assert.match(pdfResult.data.key, /^uploads\/\d{4}\/\d{2}\/[0-9a-f-]+\.pdf$/);

    assert.equal(sentCommands.length, 2);
    const input = sentCommands[0].input;
    assert.equal(input.Bucket, 'arci-uploads');
    assert.equal(input.Key, data.key);
    assert.equal(input.ContentType, 'image/png');
    assert.equal(input.CacheControl, 'public, max-age=31536000, immutable');
    assert.deepEqual(input.Body, payload);
  } finally {
    setR2ClientForTest(undefined);
  }
});
