import { randomUUID } from 'node:crypto';
import { Op, Transaction } from 'sequelize';
import {
  Response,
  Reward,
  RewardRedemption,
  RewardRule,
  transaction,
  tx,
  User,
} from '../database/index.js';
import { rewardFromRow, ruleFromRow } from '../models/reward.js';
import { ApiError } from '../utils/api-error.js';

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

export async function redeemReward(rewardId, account, { note }) {
  return transaction(async () => {
    // Lock the user row first so concurrent redeems by the same user serialize.
    const user = await User.findByPk(account.id, {
      lock: Transaction.LOCK.UPDATE,
      ...tx(),
      raw: true,
    });
    if (!user) {
      throw new ApiError(401, 'Masuk untuk melanjutkan.');
    }

    const rewardRow = await Reward.findByPk(rewardId, {
      lock: Transaction.LOCK.UPDATE,
      ...tx(),
      raw: true,
    });
    if (!rewardRow || !rewardRow.active) {
      throw new ApiError(404, 'Hadiah tidak ditemukan atau tidak tersedia.');
    }
    if (rewardRow.stock !== null && Number(rewardRow.stock) <= 0) {
      throw new ApiError(409, 'Stok hadiah sudah habis.');
    }

    const responses = await Response.findAll({
      where: { userId: account.id },
      attributes: ['points'],
      ...tx(),
      raw: true,
    });
    const earnedPoints = responses.reduce(
      (sum, row) => sum + Number(row.points),
      0,
    );
    const surveyCount = responses.length;

    const redemptions = await RewardRedemption.findAll({
      where: {
        userId: account.id,
        status: { [Op.ne]: 'rejected' },
      },
      attributes: ['id', 'rewardId', 'pointsSpent', 'createdAt'],
      ...tx(),
      raw: true,
    });
    const spentPoints = redemptions.reduce(
      (sum, row) => sum + Number(row.pointsSpent),
      0,
    );
    const balance = earnedPoints - spentPoints;

    const activeRuleRows = await RewardRule.findAll({
      where: { active: true },
      order: [
        ['sortOrder', 'ASC'],
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
      ...tx(),
      raw: true,
    });
    const activeRules = activeRuleRows.map(ruleFromRow);
    const nowMs = Date.now();

    for (const rule of activeRules) {
      if (rule.threshold === null || rule.ruleType === 'general') continue;
      switch (rule.ruleType) {
        case 'min_points':
          if (balance < rule.threshold) {
            throw new ApiError(
              400,
              `Aturan "${rule.title}": saldo minimal ${rule.threshold.toLocaleString('id-ID')} poin diperlukan untuk menukar hadiah.`,
            );
          }
          break;
        case 'min_surveys':
          if (surveyCount < rule.threshold) {
            throw new ApiError(
              400,
              `Aturan "${rule.title}": selesaikan minimal ${rule.threshold} survei sebelum menukar hadiah.`,
            );
          }
          break;
        case 'max_redemptions_per_day': {
          const dailyCount = redemptions.filter(
            item => nowMs - Date.parse(item.createdAt) < DAY_MS,
          ).length;
          if (dailyCount >= rule.threshold) {
            throw new ApiError(
              409,
              `Aturan "${rule.title}": batas penukaran ${rule.threshold} kali dalam 24 jam telah tercapai.`,
            );
          }
          break;
        }
        case 'max_redemptions_per_reward': {
          const sameRewardCount = redemptions.filter(
            item => item.rewardId === rewardId,
          ).length;
          if (sameRewardCount >= rule.threshold) {
            throw new ApiError(
              409,
              `Aturan "${rule.title}": Anda sudah mencapai batas ${rule.threshold} kali penukaran untuk hadiah ini.`,
            );
          }
          break;
        }
        case 'cooldown_hours': {
          const latestMs = redemptions.reduce(
            (max, item) => Math.max(max, Date.parse(item.createdAt) || 0),
            0,
          );
          if (latestMs > 0 && nowMs - latestMs < rule.threshold * HOUR_MS) {
            const remainingHours = Math.max(
              1,
              Math.ceil((rule.threshold * HOUR_MS - (nowMs - latestMs)) / HOUR_MS),
            );
            throw new ApiError(
              409,
              `Aturan "${rule.title}": tunggu sekitar ${remainingHours} jam sebelum menukar hadiah kembali.`,
            );
          }
          break;
        }
      }
    }

    const pointsCost = Number(rewardRow.pointsCost);
    if (balance < pointsCost) {
      throw new ApiError(
        400,
        'Poin Anda tidak mencukupi untuk menukar hadiah ini.',
      );
    }

    const nowIso = new Date(nowMs).toISOString();
    const nextStock =
      rewardRow.stock === null ? null : Number(rewardRow.stock) - 1;
    if (nextStock !== null) {
      await Reward.update(
        { stock: nextStock, updatedAt: nowIso },
        { where: { id: rewardRow.id }, ...tx() },
      );
    }

    const redemption = {
      id: randomUUID(),
      userId: account.id,
      rewardId: rewardRow.id,
      rewardTitle: rewardRow.title,
      rewardCategory: rewardRow.category,
      pointsSpent: pointsCost,
      note: note ?? '',
      status: 'pending',
      adminNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await RewardRedemption.create(redemption, tx());

    return {
      redemption,
      balance: balance - pointsCost,
      reward: rewardFromRow({
        ...rewardRow,
        stock: nextStock,
        updatedAt: nowIso,
      }),
    };
  });
}
