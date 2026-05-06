import Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

const SCOUT_DIR = path.join(os.homedir(), '.scout');
const DB_PATH = path.join(SCOUT_DIR, 'sessions.db');

export interface EventRow {
  id: string;
  session_id: string;
  type: string;
  payload: string;
  tokens_in: number;
  tokens_out: number;
  created_at: number;
  synced: number;
}

let db: Database.Database;

export function initDb(): void {
  if (!fs.existsSync(SCOUT_DIR)) {
    fs.mkdirSync(SCOUT_DIR, { recursive: true });
  }
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      tokens_in INTEGER NOT NULL DEFAULT 0,
      tokens_out INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      synced INTEGER NOT NULL DEFAULT 0
    );
  `);
}

export function createSession(id: string): void {
  db.prepare(
    'INSERT INTO sessions (id, created_at, status) VALUES (?, ?, ?)'
  ).run(id, Date.now(), 'active');
}

export function insertEvent(event: EventRow): void {
  db.prepare(`
    INSERT OR IGNORE INTO events
      (id, session_id, type, payload, tokens_in, tokens_out, created_at, synced)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    event.id,
    event.session_id,
    event.type,
    event.payload,
    event.tokens_in,
    event.tokens_out,
    event.created_at,
    event.synced
  );
}

export function markSynced(eventIds: string[]): void {
  const stmt = db.prepare('UPDATE events SET synced = 1 WHERE id = ?');
  const updateMany = db.transaction((ids: string[]) => {
    for (const id of ids) stmt.run(id);
  });
  updateMany(eventIds);
}

export function getPendingEvents(): EventRow[] {
  return db.prepare(
    'SELECT * FROM events WHERE synced = 0 ORDER BY created_at ASC'
  ).all() as EventRow[];
}

export function updateSessionStatus(
  id: string,
  status: 'complete' | 'error'
): void {
  db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(status, id);
}