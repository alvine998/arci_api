import { demoMode, resend } from '../config/index.js';

export async function sendEmail({ to, subject, text }) {
  if (demoMode) return;
  if (!resend.configured) throw new Error('Resend is not configured.');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resend.apiKey}`,
      'Content-Type': 'application/json',
      'User-Agent': 'arci-api/1.0',
    },
    body: JSON.stringify({ from: resend.from, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
  });
  const result = await response.json();
  if (!response.ok || typeof result?.id !== 'string' || !result.id.trim()) {
    throw new Error('Resend did not accept the email.');
  }
}

// Business changes have already committed. A failed notification must not
// prompt the client to repeat a submission or spend points again.
function notify(to, subject, text) {
  sendEmail({ to, subject, text }).catch(() => {
    console.warn(`Resend notification failed (${subject}).`);
  });
}

export function notifyApplication({ email, status }) {
  const messages = {
    pending: 'Pengajuan Anda untuk menjadi pembuat survei sedang ditinjau.',
    approved:
      'Pengajuan Anda disetujui. Anda kini bisa membuat survei di Studio Arci.',
    rejected:
      'Pengajuan Anda ditolak. Buka Arci untuk melihat catatan peninjau dan memperbaiki pengajuan.',
  };
  notify(email, 'Pengajuan pembuat survei Arci', messages[status]);
}

export function notifyRedemption(email, { rewardTitle, pointsSpent, status }) {
  const messages = {
    pending: 'Permintaan penukaran hadiah Anda sedang diproses.',
    fulfilled: 'Penukaran hadiah Anda selesai.',
    rejected: 'Penukaran hadiah Anda ditolak. Poin Anda telah dikembalikan.',
  };
  notify(
    email,
    'Penukaran hadiah Arci',
    `${messages[status]}\n\nHadiah: ${rewardTitle}\nPoin: ${pointsSpent}\n\nBuka Arci untuk melihat detail penukaran.`,
  );
}
