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
import { transaction } from './index.js';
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
}
