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

export function catalog(req, res) {
  res.json(publishedSurveys());
}

export function respond(req, res) {
  const input = submission.parse(req.body);
  const { item, repeated } = transaction(() =>
    recordResponse(req.params.id, req.account, input),
  );
  res.status(repeated ? 200 : 201).json(item);
}

export function studio(req, res) {
  res.json(ownedSurveys(req.account.id));
}

export function publish(req, res) {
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
  storeSurvey(survey, account.id);
  res.status(201).json(survey);
}

export function results(req, res) {
  const entry = findSurvey(req.params.id);
  if (!entry || entry.ownerId !== req.account.id) {
    throw new ApiError(404, 'Survei tidak ditemukan.');
  }
  res.json(surveyResults(entry.survey));
}

export function toggle(req, res) {
  const { active } = visibility.parse(req.body);
  const survey = setActive(req.params.id, req.account.id, active);
  if (!survey) throw new ApiError(404, 'Survei tidak ditemukan.');
  res.json(survey);
}
