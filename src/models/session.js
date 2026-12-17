import { db } from '../database/index.js';
import { getAccount } from './user.js';

export function saveSession(tokenHash, { userId, expires }) {
  db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
  db.prepare(
    'INSERT INTO sessions (tokenHash, userId, expires) VALUES (?, ?, ?)',
  ).run(tokenHash, userId, expires);
}

export function accountFromSession(tokenHash) {
  const session = db
    .prepare('SELECT userId FROM sessions WHERE tokenHash = ? AND expires > ?')
    .get(tokenHash, Date.now());
  if (session) return getAccount(session.userId);
}

export function revokeSession(tokenHash) {
  db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(tokenHash);
}
