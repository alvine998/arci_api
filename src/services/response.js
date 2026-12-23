import { earnedFor, storeResponse } from '../models/response.js';
import { findSurvey } from '../models/survey.js';
import { ApiError } from '../utils/api-error.js';

export async function recordResponse(surveyId, account, input) {
  const earned = await earnedFor(account.id, surveyId);
  if (earned) {
    return { item: earned, repeated: true };
  }
  const entry = await findSurvey(surveyId);
  if (!entry?.survey.active) {
    throw new ApiError(404, 'Survei ini sudah ditutup.');
  }
  if (entry.ownerId === account.id) {
    throw new ApiError(
      403,
      'Pembuat survei tidak dapat menjawab surveinya sendiri.',
    );
  }
  const { survey } = entry;
  if (input.answers.length !== survey.questions.length) {
    throw new ApiError(400, 'Jawab semua pertanyaan sebelum mengirim jawaban.');
  }
  for (const [index, question] of survey.questions.entries()) {
    if (
      question.type === 'choice' &&
      !question.options.includes(input.answers[index])
    ) {
      throw new ApiError(400, 'Pilih salah satu opsi yang tersedia.');
    }
  }
  const profile = {};
  for (const field of input.share) {
    if (!survey.fields.includes(field)) {
      throw new ApiError(400, 'Survei ini tidak meminta data profil tersebut.');
    }
    const value =
      field === 'city' ? input.city || account.city : account[field];
    if (!value) {
      throw new ApiError(400, 'Isi nama kota jika Anda ingin membagikannya.');
    }
    profile[field] = value;
  }
  return await storeResponse(survey, account.id, {
    id: crypto.randomUUID(),
    answers: input.answers,
    profile,
    createdAt: new Date().toISOString(),
  });
}
