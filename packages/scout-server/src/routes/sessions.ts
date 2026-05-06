import { Router } from 'express';
import { z } from 'zod';
import {
  createSession,
  getSessionsByUser,
  getSessionById,
  insertEvent,
  getEventsBySession,
  addCreditLedgerEntry,
  ServerEventRow,
} from '../db';
import { verifyJWT } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { checkCredits, OUT_OF_CREDIT_CODE } from '../credits';

export const sessionsRouter: Router = Router();

// All session routes require authentication
sessionsRouter.use(verifyJWT);

const createSessionSchema = z
  .object({
    id: z.string().uuid(),
  })
  .strict();

const postEventsSchema = z
  .object({
    events: z.array(
      z
        .object({
          id: z.string(),
          type: z.string(),
          payload: z.record(z.unknown()),
          tokens_in: z.number().int().min(0),
          tokens_out: z.number().int().min(0),
          created_at: z.number().int(),
        })
        .strict(),
    ),
  })
  .strict();

// POST /sessions
sessionsRouter.post('/', validateBody(createSessionSchema), (req, res) => {
  const { id } = req.body as z.infer<typeof createSessionSchema>;
  const userId = req.user!.id;

  const existing = getSessionById(id);
  if (existing) {
    if (existing.user_id !== userId) {
      res.status(403).json({ error: 'Forbidden', request_id: res.locals.request_id });
      return;
    }
    res.status(200).json({ sessionId: id });
    return;
  }

  createSession(id, userId);
  res.status(201).json({ sessionId: id });
});

// POST /sessions/:id/events
sessionsRouter.post('/:id/events', validateBody(postEventsSchema), (req, res) => {
  const sessionId = req.params.id;
  const userId = req.user!.id;
  const { events } = req.body as z.infer<typeof postEventsSchema>;

  // Verify session belongs to this user
  const session = getSessionById(sessionId);
  if (!session || session.user_id !== userId) {
    res.status(403).json({ error: 'Forbidden', request_id: res.locals.request_id });
    return;
  }

  // Check credits before processing any events
  const credit = checkCredits(userId);
  if (!credit.allowed) {
    res.status(OUT_OF_CREDIT_CODE).json({
      error: 'Out of credits',
      remaining: 0,
      request_id: res.locals.request_id,
    });
    return;
  }

  let inserted = 0;
  let skipped = 0;
  const receivedAt = Date.now();

  for (const ev of events) {
    // Check how many rows exist before insert to detect duplicates
    const existingBefore = getEventsBySession(sessionId).find((e) => e.id === ev.id);

    const eventRow: ServerEventRow = {
      id: ev.id,
      session_id: sessionId,
      user_id: userId,
      type: ev.type,
      payload: JSON.stringify(ev.payload),
      tokens_in: ev.tokens_in,
      tokens_out: ev.tokens_out,
      created_at: ev.created_at,
      received_at: receivedAt,
    };

    insertEvent(eventRow); // INSERT OR IGNORE — idempotent

    if (existingBefore) {
      skipped++;
    } else {
      inserted++;
      // Record token usage in credit ledger for newly inserted events
      const totalTokens = ev.tokens_in + ev.tokens_out;
      if (totalTokens > 0) {
        addCreditLedgerEntry(userId, sessionId, totalTokens);
      }
    }
  }

  res.status(200).json({ inserted, skipped });
});

// GET /sessions
sessionsRouter.get('/', (req, res) => {
  const sessions = getSessionsByUser(req.user!.id);
  res.status(200).json({ sessions });
});

// GET /sessions/:id
sessionsRouter.get('/:id', (req, res) => {
  const sessionId = req.params.id;
  const userId = req.user!.id;

  const session = getSessionById(sessionId);
  if (!session || session.user_id !== userId) {
    res.status(403).json({ error: 'Forbidden', request_id: res.locals.request_id });
    return;
  }

  const events = getEventsBySession(sessionId);
  res.status(200).json({ session, events });
});

export default sessionsRouter;