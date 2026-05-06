import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import * as dotenv from 'dotenv';
import { initDb } from './db.js';
import authRoutes from './routes/auth.js';
import sessionRoutes from './routes/sessions.js';
import usageRoutes from './routes/usage.js';

dotenv.config();

if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET environment variable is not set');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT ?? 3001;

// ─── Structured request logging ──────────────────────────────────────────────

const REDACTED_FIELDS = ['password', 'authorization', 'token'];

app.use((req: Request, res: Response, next: NextFunction) => {
  const requestId = uuidv4();
  res.locals['requestId'] = requestId;
  const start = Date.now();

  res.on('finish', () => {
    // never log auth headers or sensitive fields
    const userId = (req as Request & { user?: { id: string } }).user?.id ?? null;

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

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 10000; //will modify this later to 100, set to 10k for testing purposes
const RATE_WINDOW_MS = 60_000;

app.use((req: Request, res: Response, next: NextFunction) => {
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
    if (now > entry.resetAt) rateLimitMap.delete(ip);
  }
}, 5 * 60_000);

// ─── Middleware ───────────────────────────────────────────────────────────────

app.use(cors({
  origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json());

// ─── Routes ───────────────────────────────────────────────────────────────────

app.use('/auth', authRoutes);
app.use('/sessions', sessionRoutes);
app.use('/usage', usageRoutes);

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', ts: new Date().toISOString() });
});

// ─── Global error handler ─────────────────────────────────────────────────────

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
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

initDb();
app.listen(PORT, () => {
  process.stdout.write(JSON.stringify({
    ts: new Date().toISOString(),
    level: 'info',
    message: `Scout server running on port ${PORT}`,
  }) + '\n');
});