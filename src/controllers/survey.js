import { randomUUID } from 'node:crypto';
import { transaction } from '../database/index.js';
import {
  findSurvey,
  ownedSurveys,
  publishedSurveys,
  setActive,
  storeSurvey,
} from '../models/survey.js';
import { surveyResults } from '../models/response.js';
import { recordResponse } from '../services/response.js';
import { ApiError } from '../utils/api-error.js';
import { draft, submission, visibility } from '../validators/survey.js';

export async function catalog(req, res) {
  res.json(await publishedSurveys());
}

export async function respond(req, res) {
  const input = submission.parse(req.body);
  const { item, repeated } = await transaction(() =>
    recordResponse(req.params.id, req.account, input),
  );
  res.locals.activityMeta = {
    surveyId: req.params.id,
    ...(item?.title ? { title: item.title } : {}),
    ...(item?.points !== undefined ? { points: item.points } : {}),
    repeated: Boolean(repeated),
  };
  res.status(repeated ? 200 : 201).json(item);
}

export async function studio(req, res) {
  res.json(await ownedSurveys(req.account.id));
}

export async function publish(req, res) {
  const account = req.account;
  const input = draft.parse(req.body);
  const survey = {
    ...input,
    id: randomUUID(),
    publisher: account.role === 'company' ? account.company : account.name,
    fields: [...new Set(input.fields)],
    active: true,
    createdAt: new Date().toISOString(),
  };
  await storeSurvey(survey, account.id);
  res.locals.activityMeta = {
    surveyId: survey.id,
    title: survey.title,
    category: survey.category,
    points: survey.points,
  };
  res.status(201).json(survey);
}

export async function results(req, res) {
  const entry = await findSurvey(req.params.id);
  if (!entry || entry.ownerId !== req.account.id) {
    throw new ApiError(404, 'Survei tidak ditemukan.');
  }
  res.json(await surveyResults(entry.survey));
}

export async function toggle(req, res) {
  const { active } = visibility.parse(req.body);
  const survey = await setActive(req.params.id, req.account.id, active);
  if (!survey) throw new ApiError(404, 'Survei tidak ditemukan.');
  res.locals.activityMeta = {
    surveyId: survey.id,
    title: survey.title,
    active: survey.active,
  };
  res.json(survey);
}
