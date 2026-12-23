import { literal } from 'sequelize';
import {
  Application,
  isUniqueError,
  transaction,
  tx,
  User,
} from '../database/index.js';

const viewAttributes = [
  'userId',
  'kind',
  'fullName',
  'company',
  'registrationNumber',
  'referenceUrl',
  'purpose',
  'status',
  'reviewNote',
  'submittedAt',
  'reviewedAt',
];
const applicant = { model: User, as: 'applicant', attributes: ['email'] };

function view(row) {
  if (!row) return;
  const { 'applicant.email': email, ...application } = row;
  return { ...application, email };
}

export async function getApplication(userId) {
  const row = await Application.findOne({
    where: { userId },
    attributes: viewAttributes,
    include: [applicant],
    ...tx(),
    raw: true,
  });
  return view(row);
}

export async function listApplications() {
  const rows = await Application.findAll({
    attributes: viewAttributes,
    include: [applicant],
    order: [
      [literal("`Application`.`status` = 'pending'"), 'DESC'],
      ['submittedAt', 'DESC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(view);
}

export async function saveApplication({
  userId,
  kind,
  fullName,
  company,
  registrationNumber,
  referenceUrl,
  purpose,
  status = 'pending',
  reviewNote = '',
  submittedAt = new Date().toISOString(),
  reviewedAt = null,
  reviewerId = null,
}) {
  return transaction(async () => {
    const existing = await Application.findOne({
      where: { userId },
      attributes: ['status'],
      ...tx(),
      raw: true,
    });
    if (!existing) {
      try {
        await Application.create(
          {
            userId,
            kind,
            fullName,
            company,
            registrationNumber,
            referenceUrl,
            purpose,
            status,
            reviewNote,
            submittedAt,
            reviewedAt,
            reviewerId,
          },
          tx(),
        );
      } catch (error) {
        if (isUniqueError(error)) return;
        throw error;
      }
      return getApplication(userId);
    }
    if (existing.status !== 'rejected') return;
    const [affected] = await Application.update(
      {
        kind,
        fullName,
        company,
        registrationNumber,
        referenceUrl,
        purpose,
        status: 'pending',
        reviewNote: '',
        submittedAt,
        reviewedAt: null,
        reviewerId: null,
      },
      { where: { userId, status: 'rejected' }, ...tx() },
    );
    if (!affected) return;
    return getApplication(userId);
  });
}

export async function reviewApplication(userId, reviewerId, { status, note }) {
  return transaction(async () => {
    const [affected] = await Application.update(
      {
        status,
        reviewNote: note,
        reviewerId,
        reviewedAt: new Date().toISOString(),
      },
      { where: { userId, status: 'pending' }, ...tx() },
    );
    if (!affected) return;
    const application = await getApplication(userId);
    if (status === 'approved') {
      await User.update(
        { role: application.kind, company: application.company },
        { where: { id: userId }, ...tx() },
      );
    }
    return application;
  });
}
