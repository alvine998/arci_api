import { col, fn } from 'sequelize';
import { isUniqueError, Response, Survey, tx } from '../database/index.js';

function parse(value) {
  return typeof value === 'string' ? JSON.parse(value) : value;
}

function surveyFromRow({
  ownerId,
  questions,
  fields,
  active,
  responseCount,
  ...survey
}) {
  return {
    ...survey,
    questions: parse(questions),
    fields: parse(fields),
    ...(responseCount === undefined
      ? {}
      : { responseCount: Number(responseCount) }),
    active: Boolean(active),
  };
}

export async function storeSurvey(survey, ownerId) {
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
  try {
    await Survey.create(
      {
        id,
        ownerId,
        title,
        description,
        category,
        publisher,
        points,
        questions,
        fields,
        active: Boolean(active),
        createdAt,
      },
      tx(),
    );
  } catch (error) {
    if (!isUniqueError(error)) throw error;
  }
}

export async function findSurvey(id) {
  const row = await Survey.findByPk(id, { ...tx(), raw: true });
  if (row) return { survey: surveyFromRow(row), ownerId: row.ownerId };
}

export async function publishedSurveys() {
  const rows = await Survey.findAll({
    where: { active: true },
    order: [
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(surveyFromRow);
}

export async function ownedSurveys(ownerId) {
  const rows = await Survey.findAll({
    where: { ownerId },
    attributes: {
      include: [[fn('COUNT', col('responses.id')), 'responseCount']],
    },
    include: [{ model: Response, as: 'responses', attributes: [] }],
    group: ['Survey.id'],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(surveyFromRow);
}

export async function setActive(id, ownerId, active) {
  const row = await Survey.findOne({ where: { id, ownerId }, ...tx(), raw: true });
  if (!row) return;
  const next = Boolean(active);
  await Survey.update({ active: next }, { where: { id, ownerId }, ...tx() });
  return surveyFromRow({ ...row, active: next });
}
