"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sessionsRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = require("../db");
const auth_1 = require("../middleware/auth");
const validate_1 = require("../middleware/validate");
const credits_1 = require("../credits");
exports.sessionsRouter = (0, express_1.Router)();
// All session routes require authentication
exports.sessionsRouter.use(auth_1.verifyJWT);
const createSessionSchema = zod_1.z
    .object({
    id: zod_1.z.string().uuid(),
})
    .strict();
const postEventsSchema = zod_1.z
    .object({
    events: zod_1.z.array(zod_1.z
        .object({
        id: zod_1.z.string(),
        type: zod_1.z.string(),
        payload: zod_1.z.record(zod_1.z.unknown()),
        tokens_in: zod_1.z.number().int().min(0),
        tokens_out: zod_1.z.number().int().min(0),
        created_at: zod_1.z.number().int(),
    })
        .strict()),
})
    .strict();
// POST /sessions
exports.sessionsRouter.post('/', (0, validate_1.validateBody)(createSessionSchema), (req, res) => {
    const { id } = req.body;
    const userId = req.user.id;
    const existing = (0, db_1.getSessionById)(id);
    if (existing) {
        if (existing.user_id !== userId) {
            res.status(403).json({ error: 'Forbidden', request_id: res.locals.request_id });
            return;
        }
        res.status(200).json({ sessionId: id });
        return;
    }
    (0, db_1.createSession)(id, userId);
    res.status(201).json({ sessionId: id });
});
// POST /sessions/:id/events
exports.sessionsRouter.post('/:id/events', (0, validate_1.validateBody)(postEventsSchema), (req, res) => {
    const sessionId = req.params.id;
    const userId = req.user.id;
    const { events } = req.body;
    // Verify session belongs to this user
    const session = (0, db_1.getSessionById)(sessionId);
    if (!session || session.user_id !== userId) {
        res.status(403).json({ error: 'Forbidden', request_id: res.locals.request_id });
        return;
    }
    // Check credits before processing any events
    const credit = (0, credits_1.checkCredits)(userId);
    if (!credit.allowed) {
        res.status(credits_1.OUT_OF_CREDIT_CODE).json({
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
        const existingBefore = (0, db_1.getEventsBySession)(sessionId).find((e) => e.id === ev.id);
        const eventRow = {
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
        (0, db_1.insertEvent)(eventRow); // INSERT OR IGNORE — idempotent
        if (existingBefore) {
            skipped++;
        }
        else {
            inserted++;
            // Record token usage in credit ledger for newly inserted events
            const totalTokens = ev.tokens_in + ev.tokens_out;
            if (totalTokens > 0) {
                (0, db_1.addCreditLedgerEntry)(userId, sessionId, totalTokens);
            }
        }
    }
    res.status(200).json({ inserted, skipped });
});
// GET /sessions
exports.sessionsRouter.get('/', (req, res) => {
    const sessions = (0, db_1.getSessionsByUser)(req.user.id);
    res.status(200).json({ sessions });
});
// GET /sessions/:id
exports.sessionsRouter.get('/:id', (req, res) => {
    const sessionId = req.params.id;
    const userId = req.user.id;
    const session = (0, db_1.getSessionById)(sessionId);
    if (!session || session.user_id !== userId) {
        res.status(403).json({ error: 'Forbidden', request_id: res.locals.request_id });
        return;
    }
    const events = (0, db_1.getEventsBySession)(sessionId);
    res.status(200).json({ session, events });
});
exports.default = exports.sessionsRouter;
//# sourceMappingURL=sessions.js.map