import { db } from '../database/index.js';

function surveyFromRow({ ownerId, questions, fields, active, ...survey }) {
  return {
    ...survey,
    questions: JSON.parse(questions),
    fields: JSON.parse(fields),
    active: Boolean(active),
  };
}

export function storeSurvey(survey, ownerId) {
  const {
    id,
    title,
    description,
    category,
    publisher,
    points,
    questions,
    fields,
    active,
    createdAt,
  } = survey;
  db.prepare(
    `INSERT INTO surveys (id, ownerId, title, description, category, publisher, points, questions, fields, active, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
  ).run(
    id,
    ownerId,
    title,
    description,
    category,
    publisher,
    points,
    JSON.stringify(questions),
    JSON.stringify(fields),
    Number(active),
    createdAt,
  );
}

export function findSurvey(id) {
  const row = db.prepare('SELECT * FROM surveys WHERE id = ?').get(id);
  if (row) return { survey: surveyFromRow(row), ownerId: row.ownerId };
}

export function publishedSurveys() {
  return db
    .prepare(
      'SELECT * FROM surveys WHERE active = 1 ORDER BY createdAt DESC, id',
    )
    .all()
    .map(surveyFromRow);
}

export function ownedSurveys(ownerId) {
  return db
    .prepare(
      `SELECT surveys.*, (SELECT COUNT(*) FROM responses WHERE surveyId = surveys.id) AS responseCount
    FROM surveys WHERE ownerId = ? ORDER BY createdAt DESC, id`,
    )
    .all(ownerId)
    .map(surveyFromRow);
}

export function setActive(id, ownerId, active) {
  const row = db
    .prepare(
      'UPDATE surveys SET active = ? WHERE id = ? AND ownerId = ? RETURNING *',
    )
    .get(Number(active), id, ownerId);
  if (row) return surveyFromRow(row);
}
