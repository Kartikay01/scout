"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initDb = initDb;
exports.createSession = createSession;
exports.insertEvent = insertEvent;
exports.markSynced = markSynced;
exports.getPendingEvents = getPendingEvents;
exports.updateSessionStatus = updateSessionStatus;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const os = __importStar(require("os"));
const SCOUT_DIR = path.join(os.homedir(), '.scout');
const DB_PATH = path.join(SCOUT_DIR, 'sessions.db');
let db;
function initDb() {
    if (!fs.existsSync(SCOUT_DIR)) {
        fs.mkdirSync(SCOUT_DIR, { recursive: true });
    }
    db = new better_sqlite3_1.default(DB_PATH);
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
function createSession(id) {
    db.prepare('INSERT INTO sessions (id, created_at, status) VALUES (?, ?, ?)').run(id, Date.now(), 'active');
}
function insertEvent(event) {
    db.prepare(`
    INSERT OR IGNORE INTO events
      (id, session_id, type, payload, tokens_in, tokens_out, created_at, synced)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(event.id, event.session_id, event.type, event.payload, event.tokens_in, event.tokens_out, event.created_at, event.synced);
}
function markSynced(eventIds) {
    const stmt = db.prepare('UPDATE events SET synced = 1 WHERE id = ?');
    const updateMany = db.transaction((ids) => {
        for (const id of ids)
            stmt.run(id);
    });
    updateMany(eventIds);
}
function getPendingEvents() {
    return db.prepare('SELECT * FROM events WHERE synced = 0 ORDER BY created_at ASC').all();
}
function updateSessionStatus(id, status) {
    db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(status, id);
}
//# sourceMappingURL=db.js.map