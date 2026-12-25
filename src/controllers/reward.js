import {
  createReward,
  createRule,
  deleteReward,
  deleteRule,
  findRule,
  listAdminRedemptions,
  listAdminRewards,
  listAdminRules,
  listPublicRewards,
  listPublicRules,
  listUserRedemptions,
  updateRedemptionStatus,
  updateReward,
  updateRule,
} from '../models/reward.js';
import { notifyRedemption } from '../services/email.js';
import { redeemReward } from '../services/reward.js';
import { ApiError } from '../utils/api-error.js';
import {
  redeemInput,
  redemptionUpdate,
  rewardCreate,
  rewardUpdate,
  ruleCreate,
  ruleUpdate,
  validateRuleConsistency,
} from '../validators/reward.js';

export async function listPublic(req, res) {
  res.json(await listPublicRewards());
}

export async function listPublicRulesHandler(req, res) {
  res.json(await listPublicRules());
}

export async function myRedemptions(req, res) {
  res.json(await listUserRedemptions(req.account.id));
}

export async function redeem(req, res) {
  const input = redeemInput.parse(req.body ?? {});
  const result = await redeemReward(req.params.id, req.account, input);
  res.locals.activityMeta = {
    rewardId: req.params.id,
    rewardTitle: result.redemption?.rewardTitle,
    pointsSpent: result.redemption?.pointsSpent,
  };
  notifyRedemption(req.account.email, result.redemption);
  res.status(201).json(result);
}

export async function adminListRewards(req, res) {
  res.json(await listAdminRewards());
}

export async function adminCreateReward(req, res) {
  const input = rewardCreate.parse(req.body);
  const reward = await createReward(input);
  res.locals.activityMeta = {
    rewardId: reward.id,
    title: reward.title,
    active: reward.active,
  };
  res.status(201).json({ ...reward, redemptionCount: 0 });
}

export async function adminUpdateReward(req, res) {
  const patch = rewardUpdate.parse(req.body);
  const reward = await updateReward(req.params.id, patch);
  if (!reward) throw new ApiError(404, 'Hadiah tidak ditemukan.');
  res.locals.activityMeta = {
    rewardId: reward.id,
    title: reward.title,
    active: reward.active,
  };
  res.json(reward);
}

export async function adminDeleteReward(req, res) {
  const deleted = await deleteReward(req.params.id);
  if (!deleted) throw new ApiError(404, 'Hadiah tidak ditemukan.');
  res.locals.activityMeta = { rewardId: req.params.id };
  res.json({ deleted: true, id: req.params.id });
}

export async function adminListRules(req, res) {
  res.json(await listAdminRules());
}

export async function adminCreateRule(req, res) {
  const input = ruleCreate.parse(req.body);
  const rule = await createRule(input);
  res.locals.activityMeta = {
    ruleId: rule.id,
    title: rule.title,
    ruleType: rule.ruleType,
    active: rule.active,
  };
  res.status(201).json(rule);
}

export async function adminUpdateRule(req, res) {
  const existing = await findRule(req.params.id);
  if (!existing) throw new ApiError(404, 'Aturan hadiah tidak ditemukan.');
  const patch = ruleUpdate.parse(req.body);
  const nextType = patch.ruleType ?? existing.ruleType;
  let nextThreshold =
    patch.threshold !== undefined ? patch.threshold : existing.threshold;
  if (patch.ruleType === 'general' && patch.threshold === undefined) {
    nextThreshold = null;
    patch.threshold = null;
  }
  const error = validateRuleConsistency(nextType, nextThreshold);
  if (error) {
    throw new ApiError(400, error);
  }
  const rule = await updateRule(req.params.id, patch);
  res.locals.activityMeta = {
    ruleId: rule.id,
    title: rule.title,
    ruleType: rule.ruleType,
    active: rule.active,
  };
  res.json(rule);
}

export async function adminDeleteRule(req, res) {
  const deleted = await deleteRule(req.params.id);
  if (!deleted) throw new ApiError(404, 'Aturan hadiah tidak ditemukan.');
  res.locals.activityMeta = { ruleId: req.params.id };
  res.json({ deleted: true, id: req.params.id });
}

export async function adminListRedemptions(req, res) {
  res.json(await listAdminRedemptions());
}

export async function adminUpdateRedemption(req, res) {
  const input = redemptionUpdate.parse(req.body);
  const redemption = await updateRedemptionStatus(req.params.id, input);
  if (!redemption) throw new ApiError(404, 'Penukaran tidak ditemukan.');
  res.locals.activityMeta = {
    redemptionId: redemption.id,
    status: redemption.status,
    rewardTitle: redemption.rewardTitle,
    userEmail: redemption.userEmail,
  };
  notifyRedemption(redemption.userEmail, redemption);
  res.json(redemption);
}
