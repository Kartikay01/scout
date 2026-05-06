"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initDb = initDb;
exports.createUser = createUser;
exports.getUserByEmail = getUserByEmail;
exports.getUserById = getUserById;
exports.createSession = createSession;
exports.getSessionsByUser = getSessionsByUser;
exports.getSessionById = getSessionById;
exports.insertEvent = insertEvent;
exports.getEventsBySession = getEventsBySession;
exports.getDailyTokensUsed = getDailyTokensUsed;
exports.addCreditLedgerEntry = addCreditLedgerEntry;
exports.getUsageLast7Days = getUsageLast7Days;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const path_1 = require("path");
const uuid_1 = require("uuid");
// ─── Database singleton ───────────────────────────────────────────────────────
let db = null;
function getDb() {
    if (!db) {
        throw new Error('Database not initialized. Call initDb() first.');
    }
    return db;
}
// ─── Init ─────────────────────────────────────────────────────────────────────
function initDb() {
    const dbPath = (0, path_1.join)(process.cwd(), 'scout-server.db');
    db = new better_sqlite3_1.default(dbPath);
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
function createUser(email, passwordHash) {
    const id = (0, uuid_1.v4)();
    const created_at = Date.now();
    getDb()
        .prepare(`INSERT INTO users (id, email, password_hash, daily_token_budget, created_at)
       VALUES (?, ?, ?, 100000, ?)`)
        .run(id, email, passwordHash, created_at);
    return { id, email, password_hash: passwordHash, daily_token_budget: 100000, created_at };
}
function getUserByEmail(email) {
    return getDb()
        .prepare(`SELECT * FROM users WHERE email = ?`)
        .get(email);
}
function getUserById(id) {
    return getDb()
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(id);
}
// ─── Sessions ─────────────────────────────────────────────────────────────────
function createSession(id, userId) {
    getDb()
        .prepare(`INSERT INTO sessions (id, user_id, status, created_at) VALUES (?, ?, 'active', ?)`)
        .run(id, userId, Date.now());
}
function getSessionsByUser(userId) {
    return getDb()
        .prepare(`SELECT * FROM sessions WHERE user_id = ? ORDER BY created_at DESC`)
        .all(userId);
}
function getSessionById(id) {
    return getDb()
        .prepare(`SELECT * FROM sessions WHERE id = ?`)
        .get(id);
}
// ─── Events ───────────────────────────────────────────────────────────────────
function insertEvent(event) {
    // INSERT OR IGNORE for idempotency — duplicate event IDs are silently skipped
    getDb()
        .prepare(`INSERT OR IGNORE INTO events
         (id, session_id, user_id, type, payload, tokens_in, tokens_out, created_at, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(event.id, event.session_id, event.user_id, event.type, event.payload, event.tokens_in, event.tokens_out, event.created_at, event.received_at);
}
function getEventsBySession(sessionId) {
    return getDb()
        .prepare(`SELECT * FROM events WHERE session_id = ? ORDER BY created_at ASC`)
        .all(sessionId);
}
// ─── Credits & usage ──────────────────────────────────────────────────────────
function getDailyTokensUsed(userId) {
    const since = Date.now() - 24 * 60 * 60 * 1000; // last 24 hours
    const row = getDb()
        .prepare(`SELECT COALESCE(SUM(tokens_in + tokens_out), 0) as total
       FROM events
       WHERE user_id = ? AND received_at > ?`)
        .get(userId, since);
    return row.total;
}
function addCreditLedgerEntry(userId, sessionId, deltaTokens) {
    getDb()
        .prepare(`INSERT INTO credit_ledger (user_id, session_id, delta_tokens, created_at)
       VALUES (?, ?, ?, ?)`)
        .run(userId, sessionId, deltaTokens, Date.now());
}
function getUsageLast7Days(userId) {
    // Generate one row per day for the last 7 days, including days with zero usage
    const rows = getDb()
        .prepare(`SELECT
         date(received_at / 1000, 'unixepoch') AS date,
         SUM(tokens_in)  AS tokens_in,
         SUM(tokens_out) AS tokens_out
       FROM events
       WHERE user_id = ?
         AND received_at > ?
       GROUP BY date(received_at / 1000, 'unixepoch')
       ORDER BY date ASC`)
        .all(userId, Date.now() - 7 * 24 * 60 * 60 * 1000);
    return rows;
}
//# sourceMappingURL=db.js.map