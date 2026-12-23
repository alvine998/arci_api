import { completeProfile, updateProfile } from '../models/user.js';
import { activityFor } from '../models/response.js';
import { onboarding, profile } from '../validators/account.js';

export function account(req, res) {
  res.json(req.account);
}

export async function onboard(req, res) {
  res.json(await completeProfile(req.account.id, onboarding.parse(req.body)));
}

export async function update(req, res) {
  res.json(await updateProfile(req.account.id, profile.parse(req.body)));
}

export async function activity(req, res) {
  res.json(await activityFor(req.account.id));
}
