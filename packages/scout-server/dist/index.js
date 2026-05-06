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
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const uuid_1 = require("uuid");
const dotenv = __importStar(require("dotenv"));
const db_js_1 = require("./db.js");
const auth_js_1 = __importDefault(require("./routes/auth.js"));
const sessions_js_1 = __importDefault(require("./routes/sessions.js"));
const usage_js_1 = __importDefault(require("./routes/usage.js"));
dotenv.config();
if (!process.env.JWT_SECRET) {
    console.error('FATAL: JWT_SECRET environment variable is not set');
    process.exit(1);
}
const app = (0, express_1.default)();
const PORT = process.env.PORT ?? 3001;
// ─── Structured request logging ──────────────────────────────────────────────
const REDACTED_FIELDS = ['password', 'authorization', 'token'];
app.use((req, res, next) => {
    const requestId = (0, uuid_1.v4)();
    res.locals['requestId'] = requestId;
    const start = Date.now();
    res.on('finish', () => {
        // never log auth headers or sensitive fields
        const userId = req.user?.id ?? null;
        const logEntry = {
            ts: new Date().toISOString(),
            level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
            request_id: requestId,
            method: req.method,
            path: req.path,
            status: res.statusCode,
            duration_ms: Date.now() - start,
            user_id: userId,
        };
        process.stdout.write(JSON.stringify(logEntry) + '\n');
    });
    next();
});
// ─── In-memory rate limiter (100 req/min per IP) ─────────────────────────────
const rateLimitMap = new Map();
const RATE_LIMIT = 10000; //will modify this later to 100, set to 10k for testing purposes
const RATE_WINDOW_MS = 60_000;
app.use((req, res, next) => {
    const ip = req.ip ?? 'unknown';
    const now = Date.now();
    const entry = rateLimitMap.get(ip);
    if (!entry || now > entry.resetAt) {
        rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
        return next();
    }
    entry.count++;
    if (entry.count > RATE_LIMIT) {
        res.status(429).json({
            error: 'Too many requests',
            request_id: res.locals['requestId'],
        });
        return;
    }
    next();
});
// prune stale rate limit entries every 5 minutes
setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of rateLimitMap.entries()) {
        if (now > entry.resetAt)
            rateLimitMap.delete(ip);
    }
}, 5 * 60_000);
// ─── Middleware ───────────────────────────────────────────────────────────────
app.use((0, cors_1.default)({
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    credentials: true,
}));
app.use(express_1.default.json());
// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/auth', auth_js_1.default);
app.use('/sessions', sessions_js_1.default);
app.use('/usage', usage_js_1.default);
app.get('/health', (_req, res) => {
    res.json({ status: 'ok', ts: new Date().toISOString() });
});
// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
    process.stderr.write(JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        message: err.message,
        stack: err.stack,
    }) + '\n');
    res.status(500).json({
        error: 'Internal server error',
        request_id: res.locals['requestId'],
    });
});
// ─── Start ────────────────────────────────────────────────────────────────────
(0, db_js_1.initDb)();
app.listen(PORT, () => {
    process.stdout.write(JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        message: `Scout server running on port ${PORT}`,
    }) + '\n');
});
//# sourceMappingURL=index.js.map