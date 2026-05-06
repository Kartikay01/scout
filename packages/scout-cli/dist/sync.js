"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OutOfCreditsError = void 0;
exports.syncToServer = syncToServer;
const chalk_1 = __importDefault(require("chalk"));
const db_js_1 = require("./db.js");
class OutOfCreditsError extends Error {
    constructor() {
        super('Out of credits');
        this.name = 'OutOfCreditsError';
    }
}
exports.OutOfCreditsError = OutOfCreditsError;
async function ensureServerSession(sessionId, config) {
    const res = await fetch(`${config.serverUrl}/sessions`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.serverToken}`,
        },
        body: JSON.stringify({ id: sessionId }),
    });
    if (res.ok)
        return true;
    if (res.status === 409)
        return true;
    console.warn(chalk_1.default.yellow(`Sync warning: failed to create remote session ${sessionId}: ${res.status}`));
    return false;
}
async function syncToServer(config) {
    const pending = (0, db_js_1.getPendingEvents)();
    if (pending.length === 0)
        return;
    if (!config.serverToken || !config.serverUrl) {
        console.warn(chalk_1.default.yellow('Sync disabled: serverToken missing or server URL unavailable. Run `scout login` or set SCOUT_TOKEN to enable remote sync.'));
        return;
    }
    // group by session
    const bySession = pending.reduce((acc, e) => {
        if (!acc[e.session_id])
            acc[e.session_id] = [];
        acc[e.session_id].push(e);
        return acc;
    }, {});
    for (const [sessionId, events] of Object.entries(bySession)) {
        try {
            const created = await ensureServerSession(sessionId, config);
            if (!created)
                continue;
            const res = await fetch(`${config.serverUrl}/sessions/${sessionId}/events`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${config.serverToken}`,
                },
                body: JSON.stringify({
                    events: events.map((event) => {
                        let parsedPayload = event.payload;
                        try {
                            parsedPayload = JSON.parse(event.payload);
                        }
                        catch {
                            // keep raw payload string if parsing fails
                        }
                        return {
                            id: event.id,
                            type: event.type,
                            payload: parsedPayload,
                            tokens_in: event.tokens_in,
                            tokens_out: event.tokens_out,
                            created_at: event.created_at,
                        };
                    }),
                }),
            });
            if (res.status === 402) {
                console.log(chalk_1.default.red('\nOut of credits. Usage will not be tracked further.'));
                throw new OutOfCreditsError();
            }
            if (res.ok) {
                (0, db_js_1.markSynced)(events.map((e) => e.id));
            }
            else {
                console.warn(chalk_1.default.yellow(`Sync warning: server returned ${res.status} for session ${sessionId}`));
            }
        }
        catch (err) {
            if (err instanceof OutOfCreditsError)
                throw err;
            // network errors must not crash the CLI
            console.warn(chalk_1.default.yellow('Sync skipped: server unreachable'));
        }
    }
}
//# sourceMappingURL=sync.js.map