import { randomUUID } from 'node:crypto';
import { col, fn, literal, Transaction } from 'sequelize';
import {
  Reward,
  RewardRedemption,
  RewardRule,
  transaction,
  tx,
  User,
} from '../database/index.js';
import { ApiError } from '../utils/api-error.js';

export function rewardFromRow(row) {
  if (!row) return;
  const { redemptionCount, ...rest } = row;
  return {
    ...rest,
    pointsCost: Number(rest.pointsCost),
    stock: rest.stock == null ? null : Number(rest.stock),
    active: Boolean(rest.active),
    ...(redemptionCount === undefined
      ? {}
      : { redemptionCount: Number(redemptionCount) }),
  };
}

export function ruleFromRow(row) {
  if (!row) return;
  return {
    ...row,
    threshold: row.threshold == null ? null : Number(row.threshold),
    active: Boolean(row.active),
    sortOrder: Number(row.sortOrder),
  };
}

function redemptionFromRow(row) {
  if (!row) return;
  const { 'user.name': userName, 'user.email': userEmail, ...rest } = row;
  return {
    ...rest,
    pointsSpent: Number(rest.pointsSpent),
    ...(userName !== undefined ? { userName } : {}),
    ...(userEmail !== undefined ? { userEmail } : {}),
  };
}

const userInclude = {
  model: User,
  as: 'user',
  attributes: ['name', 'email'],
};

export async function listPublicRewards() {
  const rows = await Reward.findAll({
    where: { active: true },
    order: [
      ['pointsCost', 'ASC'],
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(rewardFromRow);
}

export async function listAdminRewards() {
  const rows = await Reward.findAll({
    attributes: {
      include: [[fn('COUNT', col('redemptions.id')), 'redemptionCount']],
    },
    include: [{ model: RewardRedemption, as: 'redemptions', attributes: [] }],
    group: ['Reward.id'],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(rewardFromRow);
}

export async function findReward(id) {
  const row = await Reward.findByPk(id, { ...tx(), raw: true });
  return rewardFromRow(row);
}

export async function createReward(input) {
  const now = new Date().toISOString();
  const id = input.id ?? randomUUID();
  await Reward.create(
    {
      id,
      title: input.title,
      description: input.description,
      category: input.category,
      pointsCost: input.pointsCost,
      stock: input.stock ?? null,
      imageUrl: input.imageUrl ?? '',
      active: input.active ?? true,
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
    },
    tx(),
  );
  return findReward(id);
}

export async function updateReward(id, patch) {
  const existing = await Reward.findByPk(id, { ...tx(), raw: true });
  if (!existing) return;
  const updatedAt = new Date().toISOString();
  await Reward.update({ ...patch, updatedAt }, { where: { id }, ...tx() });
  return findReward(id);
}

export async function deleteReward(id) {
  const affected = await Reward.destroy({ where: { id }, ...tx() });
  return affected > 0;
}

export async function listPublicRules() {
  const rows = await RewardRule.findAll({
    where: { active: true },
    order: [
      ['sortOrder', 'ASC'],
      ['createdAt', 'ASC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(ruleFromRow);
}

export async function listAdminRules() {
  const rows = await RewardRule.findAll({
    order: [
      ['sortOrder', 'ASC'],
      ['createdAt', 'ASC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(ruleFromRow);
}

export async function findRule(id) {
  const row = await RewardRule.findByPk(id, { ...tx(), raw: true });
  return ruleFromRow(row);
}

export async function createRule(input) {
  const now = new Date().toISOString();
  const id = input.id ?? randomUUID();
  await RewardRule.create(
    {
      id,
      title: input.title,
      description: input.description,
      ruleType: input.ruleType,
      threshold: input.ruleType === 'general' ? null : (input.threshold ?? null),
      active: input.active ?? true,
      sortOrder: input.sortOrder ?? 0,
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
    },
    tx(),
  );
  return findRule(id);
}

export async function updateRule(id, patch) {
  const existing = await RewardRule.findByPk(id, { ...tx(), raw: true });
  if (!existing) return;
  const updatedAt = new Date().toISOString();
  await RewardRule.update({ ...patch, updatedAt }, { where: { id }, ...tx() });
  return findRule(id);
}

export async function deleteRule(id) {
  const affected = await RewardRule.destroy({ where: { id }, ...tx() });
  return affected > 0;
}

export async function listUserRedemptions(userId) {
  const rows = await RewardRedemption.findAll({
    where: { userId },
    order: [
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(redemptionFromRow);
}

export async function listAdminRedemptions() {
  const rows = await RewardRedemption.findAll({
    include: [userInclude],
    order: [
      [literal("`RewardRedemption`.`status` = 'pending'"), 'DESC'],
      ['createdAt', 'DESC'],
      ['id', 'ASC'],
    ],
    ...tx(),
    raw: true,
  });
  return rows.map(redemptionFromRow);
}

export async function findAdminRedemption(id) {
  const row = await RewardRedemption.findByPk(id, {
    include: [userInclude],
    ...tx(),
    raw: true,
  });
  return redemptionFromRow(row);
}

export async function updateRedemptionStatus(id, { status, adminNote }) {
  return transaction(async () => {
    const row = await RewardRedemption.findByPk(id, {
      lock: Transaction.LOCK.UPDATE,
      ...tx(),
      raw: true,
    });
    if (!row) return;
    if (row.status !== 'pending') {
      throw new ApiError(409, 'Penukaran ini sudah diproses.');
    }
    const updatedAt = new Date().toISOString();
    await RewardRedemption.update(
      { status, adminNote, updatedAt },
      { where: { id }, ...tx() },
    );
    if (status === 'rejected' && row.rewardId) {
      const reward = await Reward.findByPk(row.rewardId, {
        lock: Transaction.LOCK.UPDATE,
        ...tx(),
        raw: true,
      });
      if (reward && reward.stock !== null) {
        await Reward.update(
          { stock: Number(reward.stock) + 1, updatedAt },
          { where: { id: reward.id }, ...tx() },
        );
      }
    }
    return findAdminRedemption(id);
  });
}
