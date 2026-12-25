import {
  getApplication,
  listApplications,
  reviewApplication,
  saveApplication,
} from '../models/application.js';
import { notifyApplication } from '../services/email.js';
import { ApiError } from '../utils/api-error.js';
import { review, submission } from '../validators/application.js';

export async function mine(req, res) {
  res.json({ application: (await getApplication(req.account.id)) ?? null });
}

export async function submit(req, res) {
  const input = submission.parse(req.body);
  if (req.account.role !== 'respondent') {
    throw new ApiError(409, 'Akses pembuat survei sudah aktif.');
  }
  const application = await saveApplication({
    userId: req.account.id,
    ...input,
    company: input.kind === 'company' ? input.company : '',
    registrationNumber:
      input.kind === 'company' ? input.registrationNumber : '',
  });
  if (!application)
    throw new ApiError(409, 'Pengajuan Anda sudah masuk dan sedang ditinjau.');
  res.locals.activityMeta = {
    kind: application.kind,
    company: application.company || undefined,
  };
  notifyApplication(application);
  res.status(201).json(application);
}

export async function list(req, res) {
  res.json(await listApplications());
}

export async function decide(req, res) {
  const { userId } = req.params;
  if (req.account.id === userId) {
    throw new ApiError(
      403,
      'Peninjau tidak dapat memproses pengajuannya sendiri.',
    );
  }
  const application = await reviewApplication(
    userId,
    req.account.id,
    review.parse(req.body),
  );
  if (!application)
    throw new ApiError(
      409,
      'Pengajuan ini sudah diproses atau tidak tersedia.',
    );
  res.locals.activityMeta = {
    targetUserId: userId,
    status: application.status,
    applicantName: application.fullName,
  };
  notifyApplication(application);
  res.json(application);
}
