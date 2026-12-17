import { completeProfile, updateProfile } from '../models/user.js';
import { activityFor } from '../models/response.js';
import { onboarding, profile } from '../validators/account.js';

export function account(req, res) {
  res.json(req.account);
}

export function onboard(req, res) {
  res.json(completeProfile(req.account.id, onboarding.parse(req.body)));
}

export function update(req, res) {
  res.json(updateProfile(req.account.id, profile.parse(req.body)));
}

export function activity(req, res) {
  res.json(activityFor(req.account.id));
}
