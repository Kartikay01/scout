import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';

// ─── Test app factory ─────────────────────────────────────────────────────────
// Each test suite gets a fresh in-memory DB to guarantee isolation

import { initDb } from '../db';

// We need to swap the db path to :memory: for tests.
// We do this by mocking the module before importing routes.
// Simpler approach: use a temp file per test run.
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

function createTestApp() {
  // Point DB to a temp directory for full isolation
  const tmpDir = mkdtempSync(join(tmpdir(), 'scout-test-'));
  const originalCwd = process.cwd;
  process.cwd = () => tmpDir;

  process.env.JWT_SECRET = 'test-secret-key-for-vitest-only-32chars';

  // Re-import db module to get fresh state
  // (In real test setup, you'd use dependency injection; here we use the singleton)
  initDb();

  const app = express();
  app.use(express.json());

  // Attach request_id to locals for all requests
  app.use((_req, res, next) => {
    res.locals.request_id = uuidv4();
    next();
  });

  const { authRouter } = require('../routes/auth');
  const { sessionsRouter } = require('../routes/sessions');
  const { usageRouter } = require('../routes/usage');

  app.use('/auth', authRouter);
  app.use('/sessions', sessionsRouter);
  app.use('/usage', usageRouter);

  process.cwd = originalCwd;

  return { app, tmpDir };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function registerAndLogin(app: express.Express, email: string, password = 'password123') {
  const reg = await request(app).post('/auth/register').send({ email, password });
  expect(reg.status).toBe(201);
  return reg.body as { userId: string; token: string };
}

function makeEvent(overrides: Partial<{
  id: string;
  type: string;
  tokens_in: number;
  tokens_out: number;
}> = {}) {
  return {
    id: uuidv4(),
    type: 'assistant_message',
    payload: { content: 'hello' },
    tokens_in: 100,
    tokens_out: 200,
    created_at: Date.now(),
    ...overrides,
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Sessions API', () => {
  // ── 1. Happy path ────────────────────────────────────────────────────────────
  describe('1. Happy path — register → login → create session → post events → get usage', () => {
    it('records tokens and usage endpoint returns correct totals', async () => {
      const { app } = createTestApp();

      // Register
      const { token } = await registerAndLogin(app, 'happy@example.com');

      // Login (separate call to verify it works independently)
      const login = await request(app)
        .post('/auth/login')
        .send({ email: 'happy@example.com', password: 'password123' });
      expect(login.status).toBe(200);
      expect(login.body).toHaveProperty('token');

      // Create session
      const sessionId = uuidv4();
      const createRes = await request(app)
        .post('/sessions')
        .set('Authorization', `Bearer ${token}`)
        .send({ id: sessionId });
      expect(createRes.status).toBe(201);
      expect(createRes.body.sessionId).toBe(sessionId);

      // Post events
      const events = [
        makeEvent({ tokens_in: 500, tokens_out: 1000 }),
        makeEvent({ tokens_in: 300, tokens_out: 600 }),
      ];
      const eventsRes = await request(app)
        .post(`/sessions/${sessionId}/events`)
        .set('Authorization', `Bearer ${token}`)
        .send({ events });
      expect(eventsRes.status).toBe(200);
      expect(eventsRes.body.inserted).toBe(2);
      expect(eventsRes.body.skipped).toBe(0);

      // Get usage — should reflect the posted tokens
      const usageRes = await request(app)
        .get('/usage')
        .set('Authorization', `Bearer ${token}`);
      expect(usageRes.status).toBe(200);
      expect(usageRes.body.totals.tokens_in).toBe(800);
      expect(usageRes.body.totals.tokens_out).toBe(1600);

      // Cost: (800/1M * 3) + (1600/1M * 15) = 0.0000024 + 0.000024 = 0.0000264
      expect(usageRes.body.totals.cost_usd).toBeGreaterThan(0);
      expect(usageRes.body.days.length).toBeGreaterThan(0);
    });
  });

  // ── 2. Out-of-credit path ─────────────────────────────────────────────────────
  describe('2. Out-of-credit path', () => {
    it('returns 402 when daily token budget is exhausted', async () => {
      const { app, tmpDir } = createTestApp();

      const { token, userId } = await registerAndLogin(app, 'broke@example.com') as { token: string; userId: string };

      // Set budget to 1 token — any event will exceed it
      const db = new Database(join(tmpDir, 'scout-server.db'));
      db.prepare('UPDATE users SET daily_token_budget = 1 WHERE id = ?').run(userId);
      // Simulate having already used the budget
      db.prepare(
        `INSERT INTO events (id, session_id, user_id, type, payload, tokens_in, tokens_out, created_at, received_at)
         VALUES (?, ?, ?, 'user_message', '{}', 1, 0, ?, ?)`,
      ).run(uuidv4(), uuidv4(), userId, Date.now(), Date.now());
      db.close();

      const sessionId = uuidv4();
      await request(app)
        .post('/sessions')
        .set('Authorization', `Bearer ${token}`)
        .send({ id: sessionId });

      const eventsRes = await request(app)
        .post(`/sessions/${sessionId}/events`)
        .set('Authorization', `Bearer ${token}`)
        .send({ events: [makeEvent({ tokens_in: 100, tokens_out: 200 })] });

      expect(eventsRes.status).toBe(402);
      expect(eventsRes.body.error).toBe('Out of credits');
      expect(eventsRes.body.remaining).toBe(0);
    });
  });

  // ── 3. Idempotency ────────────────────────────────────────────────────────────
  describe('3. Idempotency — posting the same events twice', () => {
    it('second call returns inserted:0, skipped:N with no duplicate rows', async () => {
      const { app } = createTestApp();

      const { token } = await registerAndLogin(app, 'idempotent@example.com');

      const sessionId = uuidv4();
      await request(app)
        .post('/sessions')
        .set('Authorization', `Bearer ${token}`)
        .send({ id: sessionId });

      const events = [makeEvent(), makeEvent(), makeEvent()];

      // First POST
      const first = await request(app)
        .post(`/sessions/${sessionId}/events`)
        .set('Authorization', `Bearer ${token}`)
        .send({ events });
      expect(first.status).toBe(200);
      expect(first.body.inserted).toBe(3);
      expect(first.body.skipped).toBe(0);

      // Second POST — exact same events
      const second = await request(app)
        .post(`/sessions/${sessionId}/events`)
        .set('Authorization', `Bearer ${token}`)
        .send({ events });
      expect(second.status).toBe(200);
      expect(second.body.inserted).toBe(0);
      expect(second.body.skipped).toBe(3);

      // Verify session endpoint shows exactly 3 events
      const sessionRes = await request(app)
        .get(`/sessions/${sessionId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(sessionRes.status).toBe(200);
      expect(sessionRes.body.events).toHaveLength(3);
    });
  });

  // ── 4. Unauthorized cross-user access ─────────────────────────────────────────
  describe('4. Unauthorized cross-user access', () => {
    it('returns 403 when accessing another user\'s session', async () => {
      const { app } = createTestApp();

      // User A creates a session
      const { token: tokenA } = await registerAndLogin(app, 'user-a@example.com');
      const sessionId = uuidv4();
      await request(app)
        .post('/sessions')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ id: sessionId });

      // User B tries to read it
      const { token: tokenB } = await registerAndLogin(app, 'user-b@example.com');
      const res = await request(app)
        .get(`/sessions/${sessionId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(403);
      expect(res.body.error).toBe('Forbidden');
    });

    it('returns 403 when posting events to another user\'s session', async () => {
      const { app } = createTestApp();

      const { token: tokenA } = await registerAndLogin(app, 'owner@example.com');
      const sessionId = uuidv4();
      await request(app)
        .post('/sessions')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ id: sessionId });

      const { token: tokenB } = await registerAndLogin(app, 'attacker@example.com');
      const res = await request(app)
        .post(`/sessions/${sessionId}/events`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ events: [makeEvent()] });

      expect(res.status).toBe(403);
    });
  });
});