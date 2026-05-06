import Database from 'better-sqlite3';
import { join } from 'path';
import { v4 as uuidv4 } from 'uuid';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  daily_token_budget: number;
  created_at: number;
}

export interface SessionRow {
  id: string;
  user_id: string;
  status: 'active' | 'complete' | 'error';
  created_at: number;
}

export interface ServerEventRow {
  id: string;
  session_id: string;
  user_id: string;
  type: string;
  payload: string; // JSON stringified
  tokens_in: number;
  tokens_out: number;
  created_at: number;
  received_at: number;
}

export interface UsageByDay {
  date: string;       // ISO date string e.g. "2024-01-15"
  tokens_in: number;
  tokens_out: number;
}

// ─── Database singleton ───────────────────────────────────────────────────────

let db: Database.Database | null = null;

function getDb(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return db;
}

// ─── Init ─────────────────────────────────────────────────────────────────────

export function initDb(): void {
  const dbPath = join(process.cwd(), 'scout-server.db');
  db = new Database(dbPath);

  // Enable WAL mode for better concurrent read performance
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id                 TEXT    PRIMARY KEY,
      email              TEXT    UNIQUE NOT NULL,
      password_hash      TEXT    NOT NULL,
      daily_token_budget INTEGER NOT NULL DEFAULT 100000,
      created_at         INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS events (
      id          TEXT    PRIMARY KEY,
      session_id  TEXT    NOT NULL,
      user_id     TEXT    NOT NULL,
      type        TEXT    NOT NULL,
      payload     TEXT    NOT NULL,
      tokens_in   INTEGER NOT NULL DEFAULT 0,
      tokens_out  INTEGER NOT NULL DEFAULT 0,
      created_at  INTEGER NOT NULL,
      received_at INTEGER NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS credit_ledger (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    TEXT    NOT NULL,
      session_id TEXT    NOT NULL,
      delta_tokens INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);
}

// ─── Users ────────────────────────────────────────────────────────────────────

export function createUser(email: string, passwordHash: string): UserRow {
  const id = uuidv4();
  const created_at = Date.now();
  getDb()
    .prepare(
      `INSERT INTO users (id, email, password_hash, daily_token_budget, created_at)
       VALUES (?, ?, ?, 100000, ?)`,
    )
    .run(id, email, passwordHash, created_at);

  return { id, email, password_hash: passwordHash, daily_token_budget: 100000, created_at };
}

export function getUserByEmail(email: string): UserRow | undefined {
  return getDb()
    .prepare(`SELECT * FROM users WHERE email = ?`)
    .get(email) as UserRow | undefined;
}

export function getUserById(id: string): UserRow | undefined {
  return getDb()
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(id) as UserRow | undefined;
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export function createSession(id: string, userId: string): void {
  getDb()
    .prepare(
      `INSERT INTO sessions (id, user_id, status, created_at) VALUES (?, ?, 'active', ?)`,
    )
    .run(id, userId, Date.now());
}

export function getSessionsByUser(userId: string): SessionRow[] {
  return getDb()
    .prepare(`SELECT * FROM sessions WHERE user_id = ? ORDER BY created_at DESC`)
    .all(userId) as SessionRow[];
}

export function getSessionById(id: string): SessionRow | undefined {
  return getDb()
    .prepare(`SELECT * FROM sessions WHERE id = ?`)
    .get(id) as SessionRow | undefined;
}

// ─── Events ───────────────────────────────────────────────────────────────────

export function insertEvent(event: ServerEventRow): void {
  // INSERT OR IGNORE for idempotency — duplicate event IDs are silently skipped
  getDb()
    .prepare(
      `INSERT OR IGNORE INTO events
         (id, session_id, user_id, type, payload, tokens_in, tokens_out, created_at, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      event.id,
      event.session_id,
      event.user_id,
      event.type,
      event.payload,
      event.tokens_in,
      event.tokens_out,
      event.created_at,
      event.received_at,
    );
}

export function getEventsBySession(sessionId: string): ServerEventRow[] {
  return getDb()
    .prepare(`SELECT * FROM events WHERE session_id = ? ORDER BY created_at ASC`)
    .all(sessionId) as ServerEventRow[];
}

// ─── Credits & usage ──────────────────────────────────────────────────────────

export function getDailyTokensUsed(userId: string): number {
  const since = Date.now() - 24 * 60 * 60 * 1000; // last 24 hours
  const row = getDb()
    .prepare(
      `SELECT COALESCE(SUM(tokens_in + tokens_out), 0) as total
       FROM events
       WHERE user_id = ? AND received_at > ?`,
    )
    .get(userId, since) as { total: number };
  return row.total;
}

export function getEventCountByUser(userId: string): number {
  const row = getDb()
    .prepare(`SELECT COUNT(*) as count FROM events WHERE user_id = ?`)
    .get(userId) as { count: number };
  return row.count;
}

export function addCreditLedgerEntry(
  userId: string,
  sessionId: string,
  deltaTokens: number,
): void {
  getDb()
    .prepare(
      `INSERT INTO credit_ledger (user_id, session_id, delta_tokens, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(userId, sessionId, deltaTokens, Date.now());
}

export function getUsageLast7Days(userId: string): UsageByDay[] {
  // Generate one row per day for the last 7 days, including days with zero usage
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  
  const rows = getDb()
    .prepare(
      `SELECT
         date(received_at / 1000, 'unixepoch') AS date,
         SUM(tokens_in)  AS tokens_in,
         SUM(tokens_out) AS tokens_out
       FROM events
       WHERE user_id = ?
         AND received_at > ?
       GROUP BY date(received_at / 1000, 'unixepoch')
       ORDER BY date ASC`,
    )
    .all(userId, sevenDaysAgoMs) as UsageByDay[];

  // Generate all 7 dates (including those with zero usage)
  const allDates: UsageByDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const dateStr = d.toISOString().split('T')[0]; // YYYY-MM-DD format
    const existing = rows.find(r => r.date === dateStr);
    allDates.push(existing ?? { date: dateStr, tokens_in: 0, tokens_out: 0 });
  }

  return allDates;
}