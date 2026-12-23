import { Op } from 'sequelize';
import { Session, tx } from '../database/index.js';
import { getAccount } from './user.js';

export async function saveSession(tokenHash, { userId, expires }) {
  await Session.destroy({
    where: { expires: { [Op.lte]: Date.now() } },
    ...tx(),
  });
  await Session.create({ tokenHash, userId, expires }, tx());
}

export async function accountFromSession(tokenHash) {
  const session = await Session.findOne({
    where: { tokenHash, expires: { [Op.gt]: Date.now() } },
    attributes: ['userId'],
    ...tx(),
    raw: true,
  });
  if (session) return getAccount(session.userId);
}

export async function revokeSession(tokenHash) {
  await Session.destroy({ where: { tokenHash }, ...tx() });
}
