import { isUniqueError, Response, Survey, tx } from '../database/index.js';

function parse(value) {
  return typeof value === 'string' ? JSON.parse(value) : value;
}

function activity(row) {
  if (!row) return;
  const { 'survey.title': title, ...item } = row;
  return { ...item, title };
}

const surveyInclude = { model: Survey, as: 'survey', attributes: ['title'] };

export async function earnedFor(
  userId,
  surveyId,
  { useTransaction = true } = {},
) {
  const row = await Response.findOne({
    where: { userId, surveyId },
    include: [surveyInclude],
    ...(useTransaction ? tx() : {}),
    raw: true,
  });
  return activity(row);
}

export async function activityFor(userId) {
  const rows = await Response.findAll({
    where: { userId },
    include: [surveyInclude],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(activity);
}

export async function storeResponse(
  survey,
  userId,
  { id, answers, profile, createdAt },
) {
  try {
    await Response.create(
      {
        id,
        surveyId: survey.id,
        userId,
        answers,
        profile,
        points: survey.points,
        createdAt,
      },
      tx(),
    );
  } catch (error) {
    if (!isUniqueError(error)) throw error;
    const item =
      (await earnedFor(userId, survey.id)) ??
      (await earnedFor(userId, survey.id, { useTransaction: false }));
    return { item, repeated: true };
  }
  return { item: await earnedFor(userId, survey.id), repeated: false };
}

export async function surveyResults(survey) {
  const rows = await Response.findAll({
    where: { surveyId: survey.id },
    attributes: ['id', 'answers', 'profile', 'createdAt'],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return {
    survey,
    submissions: rows.map(row => ({
      ...row,
      answers: parse(row.answers),
      profile: parse(row.profile),
    })),
  };
}
