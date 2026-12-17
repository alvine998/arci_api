import { db, transaction } from '../database/index.js';

const selectApplication = `SELECT a.userId, u.email, a.kind, a.fullName, a.company,
  a.registrationNumber, a.referenceUrl, a.purpose, a.status, a.reviewNote, a.submittedAt, a.reviewedAt
  FROM applications a JOIN users u ON u.id = a.userId`;

export function getApplication(userId) {
  return db.prepare(selectApplication + ' WHERE a.userId = ?').get(userId);
}

export function listApplications() {
  return db
    .prepare(
      selectApplication +
        " ORDER BY (a.status = 'pending') DESC, a.submittedAt DESC",
    )
    .all();
}

export function saveApplication({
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
  const result = db
    .prepare(
      `INSERT INTO applications
    (userId, kind, fullName, company, registrationNumber, referenceUrl, purpose, status,
      reviewNote, submittedAt, reviewedAt, reviewerId)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(userId) DO UPDATE SET
      kind = excluded.kind, fullName = excluded.fullName, company = excluded.company,
      registrationNumber = excluded.registrationNumber, referenceUrl = excluded.referenceUrl,
      purpose = excluded.purpose, status = 'pending', reviewNote = '', submittedAt = excluded.submittedAt,
      reviewedAt = NULL, reviewerId = NULL
    WHERE applications.status = 'rejected'`,
    )
    .run(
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
    );
  if (result.changes) return getApplication(userId);
}

export function reviewApplication(userId, reviewerId, { status, note }) {
  return transaction(() => {
    const result = db
      .prepare(
        `UPDATE applications SET status = ?, reviewNote = ?, reviewerId = ?, reviewedAt = ?
      WHERE userId = ? AND status = 'pending'`,
      )
      .run(status, note, reviewerId, new Date().toISOString(), userId);
    if (!result.changes) return;
    const application = getApplication(userId);
    if (status === 'approved') {
      db.prepare('UPDATE users SET role = ?, company = ? WHERE id = ?').run(
        application.kind,
        application.company,
        userId,
      );
    }
    return application;
  });
}
