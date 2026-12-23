import { POLICY_VERSION } from '../config/policies.js';
import {
  demoMode,
  demoPassword,
  demoReviewer,
  seedCatalog,
} from '../config/index.js';
import { hashPassword } from '../utils/crypto.js';
import { addUser, findUserByEmail } from '../models/user.js';
import { storeResponse } from '../models/response.js';
import { storeSurvey } from '../models/survey.js';
import { saveApplication } from '../models/application.js';
import { createReward, createRule } from '../models/reward.js';
import { recordActivityLog } from '../models/activity-log.js';
import { Settings, transaction, tx } from './index.js';
import { seedSurveys } from './catalog.js';

const example = {
  id: 'demo-transportasi',
  publisher: 'Ruang Kota Studio',
  title: 'Pilihan transportasi harian',
  description:
    'Contoh jajak pendapat tentang cara warga bepergian sehari-hari.',
  category: 'Community',
  points: 125,
  questions: [
    {
      prompt: 'Transportasi apa yang paling sering Anda gunakan?',
      type: 'choice',
      options: ['Angkutan umum', 'Kendaraan pribadi', 'Jalan kaki atau sepeda'],
    },
  ],
  fields: [],
  active: true,
  createdAt: '2026-01-05T08:00:00.000Z',
};

export async function initializeData() {
  if (seedCatalog) {
    await transaction(async () => {
      for (const survey of seedSurveys) await storeSurvey(survey, null);
      const seededRewards = await Settings.findByPk('rewards_seeded', tx());
      if (!seededRewards) {
        await insertSeedRewards();
        await Settings.create({ key: 'rewards_seeded', value: '1' }, tx());
      }
    });
  }
  if (!demoMode || (await findUserByEmail('responden@arci.test'))) return;
  const password = await hashPassword(demoPassword);
  await transaction(async () => {
    if (!(await findUserByEmail('responden@arci.test'))) {
      await insertDemo(password);
    }
  });
}

async function insertSeedRewards() {
  const date = '2026-01-05T08:00:00.000Z';
  const rewards = [
    {
      id: 'seed-reward-kopi',
      title: 'Voucher Kopi Rp25.000',
      description:
        'Tukarkan poin Anda dengan voucher minuman kopi yang berlaku di jaringan kedai mitra.',
      category: 'Voucher',
      pointsCost: 100,
      stock: 50,
      imageUrl: '',
      active: true,
      createdAt: date,
      updatedAt: date,
    },
    {
      id: 'seed-reward-pulsa',
      title: 'Pulsa Rp15.000',
      description:
        'Isi ulang pulsa untuk semua operator seluler di Indonesia. Cantumkan nomor ponsel di catatan pengiriman.',
      category: 'Pulsa',
      pointsCost: 150,
      stock: 30,
      imageUrl: '',
      active: true,
      createdAt: date,
      updatedAt: date,
    },
    {
      id: 'seed-reward-ewallet',
      title: 'Saldo E-Wallet Rp30.000',
      description:
        'Saldo dompet digital yang dikirim dalam 1-2 hari kerja setelah penukaran disetujui.',
      category: 'E-Wallet',
      pointsCost: 300,
      stock: null,
      imageUrl: '',
      active: true,
      createdAt: date,
      updatedAt: date,
    },
  ];
  for (const reward of rewards) {
    await createReward(reward);
  }

  const rules = [
    {
      id: 'seed-rule-min-surveys',
      title: 'Minimal 1 survei selesai',
      description:
        'Anda perlu menyelesaikan minimal satu survei aktif sebelum dapat melakukan penukaran hadiah.',
      ruleType: 'min_surveys',
      threshold: 1,
      active: true,
      sortOrder: 1,
      createdAt: date,
      updatedAt: date,
    },
    {
      id: 'seed-rule-daily-limit',
      title: 'Batas penukaran harian',
      description:
        'Setiap akun dapat melakukan maksimal 3 kali penukaran hadiah dalam 24 jam terakhir.',
      ruleType: 'max_redemptions_per_day',
      threshold: 3,
      active: true,
      sortOrder: 2,
      createdAt: date,
      updatedAt: date,
    },
    {
      id: 'seed-rule-general',
      title: 'Proses verifikasi pengiriman',
      description:
        'Penukaran hadiah diproses dalam 1-2 hari kerja. Pastikan catatan pengiriman (nomor ponsel atau email) sudah benar.',
      ruleType: 'general',
      threshold: null,
      active: true,
      sortOrder: 3,
      createdAt: date,
      updatedAt: date,
    },
  ];
  for (const rule of rules) {
    await createRule(rule);
  }
}

async function insertDemo(password) {
  const date = '2026-01-05T08:00:00.000Z';
  const profiles = [
    {
      id: 'demo-responden',
      name: 'Rani Contoh',
      email: 'responden@arci.test',
      role: 'respondent',
      company: '',
      gender: 'female',
    },
    {
      id: 'demo-individu',
      name: 'Bima Contoh',
      email: 'individu@arci.test',
      role: 'individual',
      company: '',
      gender: 'male',
    },
    {
      id: 'demo-perusahaan',
      name: 'Tari Contoh',
      email: 'perusahaan@arci.test',
      role: 'company',
      company: 'Ruang Kota Studio',
      gender: 'female',
    },
    {
      id: 'demo-pemohon',
      name: 'Nadia Contoh',
      email: 'pemohon@arci.test',
      role: 'respondent',
      company: '',
      gender: 'female',
    },
    {
      id: 'demo-peninjau',
      name: 'Peninjau Demo',
      email: demoReviewer,
      role: 'respondent',
      adminRole: 'super_admin',
      company: '',
      gender: 'male',
    },
  ];
  for (const [index, profile] of profiles.entries()) {
    await addUser({
      ...profile,
      password,
      phone: `+6200000000${index}`,
      city: 'Jakarta',
      privacyVersion: POLICY_VERSION,
      termsVersion: POLICY_VERSION,
      consentedAt: date,
    });
  }

  await saveApplication({
    userId: 'demo-individu',
    kind: 'individual',
    fullName: 'Bima Contoh',
    company: '',
    registrationNumber: '',
    referenceUrl: 'https://example.org',
    purpose: 'Riset kegiatan lingkungan.',
    status: 'approved',
    reviewNote: '',
    submittedAt: date,
    reviewedAt: date,
    reviewerId: 'demo-peninjau',
  });
  await saveApplication({
    userId: 'demo-perusahaan',
    kind: 'company',
    fullName: 'Tari Contoh',
    company: 'Ruang Kota Studio',
    registrationNumber: 'DEMO-123',
    referenceUrl: 'https://example.org',
    purpose: 'Survei transportasi perkotaan.',
    status: 'approved',
    reviewNote: '',
    submittedAt: date,
    reviewedAt: date,
    reviewerId: 'demo-peninjau',
  });
  await saveApplication({
    userId: 'demo-pemohon',
    kind: 'individual',
    fullName: 'Nadia Contoh',
    company: '',
    registrationNumber: '',
    referenceUrl: 'https://example.org',
    purpose: 'Menyusun survei komunitas.',
    status: 'pending',
    reviewNote: '',
    submittedAt: date,
    reviewedAt: null,
  });
  await storeSurvey(example, 'demo-perusahaan');
  await storeResponse(example, 'demo-responden', {
    id: 'demo-jawaban',
    answers: ['Angkutan umum'],
    profile: {},
    createdAt: date,
  });

  const seedLogs = [
    {
      id: 'demo-log-review-individu',
      actorId: 'demo-peninjau',
      actorName: 'Peninjau Demo',
      actorEmail: demoReviewer,
      actorRole: 'respondent',
      actorType: 'admin',
      method: 'PATCH',
      path: '/api/review/applications/demo-individu',
      action: 'application.review',
      category: 'application',
      summary: 'Meninjau pengajuan pembuat survei',
      resourceType: 'application',
      resourceId: 'demo-individu',
      statusCode: 200,
      outcome: 'success',
      durationMs: 24,
      ipAddress: '127.0.0.1',
      userAgent: 'ARCI Seed',
      details: { status: 'approved', applicantName: 'Bima Contoh' },
      createdAt: '2026-01-05T08:05:00.000Z',
    },
    {
      id: 'demo-log-review-perusahaan',
      actorId: 'demo-peninjau',
      actorName: 'Peninjau Demo',
      actorEmail: demoReviewer,
      actorRole: 'respondent',
      actorType: 'admin',
      method: 'PATCH',
      path: '/api/review/applications/demo-perusahaan',
      action: 'application.review',
      category: 'application',
      summary: 'Meninjau pengajuan pembuat survei',
      resourceType: 'application',
      resourceId: 'demo-perusahaan',
      statusCode: 200,
      outcome: 'success',
      durationMs: 19,
      ipAddress: '127.0.0.1',
      userAgent: 'ARCI Seed',
      details: { status: 'approved', applicantName: 'Tari Contoh' },
      createdAt: '2026-01-05T08:06:00.000Z',
    },
    {
      id: 'demo-log-publish-survey',
      actorId: 'demo-perusahaan',
      actorName: 'Tari Contoh',
      actorEmail: 'perusahaan@arci.test',
      actorRole: 'company',
      actorType: 'user',
      method: 'POST',
      path: '/api/studio',
      action: 'studio.publish',
      category: 'studio',
      summary: 'Menerbitkan survei baru',
      resourceType: 'survey',
      resourceId: 'demo-transportasi',
      statusCode: 201,
      outcome: 'success',
      durationMs: 31,
      ipAddress: '127.0.0.1',
      userAgent: 'ARCI Seed',
      details: {
        title: example.title,
        category: example.category,
        points: example.points,
      },
      createdAt: '2026-01-05T08:10:00.000Z',
    },
    {
      id: 'demo-log-survey-response',
      actorId: 'demo-responden',
      actorName: 'Rani Contoh',
      actorEmail: 'responden@arci.test',
      actorRole: 'respondent',
      actorType: 'user',
      method: 'POST',
      path: '/api/surveys/demo-transportasi/responses',
      action: 'survey.respond',
      category: 'survey',
      summary: 'Mengirim jawaban survei',
      resourceType: 'survey',
      resourceId: 'demo-transportasi',
      statusCode: 201,
      outcome: 'success',
      durationMs: 28,
      ipAddress: '127.0.0.1',
      userAgent: 'ARCI Seed',
      details: { title: example.title, points: example.points, repeated: false },
      createdAt: '2026-01-05T08:15:00.000Z',
    },
  ];
  for (const log of seedLogs) {
    await recordActivityLog(log);
  }
}
