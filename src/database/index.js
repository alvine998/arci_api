import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { databasePath, demoMode } from '../config/index.js';

if (databasePath !== ':memory:') {
  mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 });
}
export const db = new DatabaseSync(databasePath);
db.exec(
  'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;',
);

// Keep transactions synchronous so another HTTP request cannot interleave writes.
export function transaction(work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

transaction(() => {
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const mode = demoMode ? 'demo' : 'live';
  db.prepare(
    "INSERT OR IGNORE INTO settings (key, value) VALUES ('mode', ?)",
  ).run(mode);
  if (
    db.prepare("SELECT value FROM settings WHERE key = 'mode'").get().value !==
    mode
  ) {
    throw new Error(
      'Use separate ARCI_DATABASE files for demo and live accounts.',
    );
  }
});
