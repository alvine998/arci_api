import { db } from '../database/index.js';

const activityQuery = `SELECT r.id, r.surveyId, s.title, r.points, r.createdAt
  FROM responses r JOIN surveys s ON s.id = r.surveyId WHERE r.userId = ?`;

export function earnedFor(userId, surveyId) {
  return db
    .prepare(activityQuery + ' AND r.surveyId = ?')
    .get(userId, surveyId);
}

export function activityFor(userId) {
  return db
    .prepare(activityQuery + ' ORDER BY r.createdAt DESC, r.id')
    .all(userId);
}

export function storeResponse(
  survey,
  userId,
  { id, answers, profile, createdAt },
) {
  const result = db
    .prepare(
      `INSERT INTO responses (id, surveyId, userId, answers, profile, points, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(surveyId, userId) DO NOTHING`,
    )
    .run(
      id,
      survey.id,
      userId,
      JSON.stringify(answers),
      JSON.stringify(profile),
      survey.points,
      createdAt,
    );
  return { item: earnedFor(userId, survey.id), repeated: result.changes === 0 };
}

export function surveyResults(survey) {
  const rows = db
    .prepare(
      `SELECT id, answers, profile, createdAt FROM responses
    WHERE surveyId = ? ORDER BY createdAt DESC, id`,
    )
    .all(survey.id);
  return {
    survey,
    submissions: rows.map(row => ({
      ...row,
      answers: JSON.parse(row.answers),
      profile: JSON.parse(row.profile),
    })),
  };
}
