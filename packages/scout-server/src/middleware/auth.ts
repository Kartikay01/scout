import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

// Throw at module load time if JWT_SECRET is missing — fast failure beats silent bugs
function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not set');
  }
  return secret;
}

// Augment Express Request so downstream handlers get full type safety
declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string };
    }
  }
}

interface JwtPayload {
  userId: string;
  email: string;
}

export function signToken(userId: string, email: string): string {
  return jwt.sign({ userId, email } satisfies JwtPayload, getJwtSecret(), {
    expiresIn: '7d',
  });
}

export function verifyJWT(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized', request_id: res.locals.request_id });
    return;
  }

  const token = authHeader.slice(7);

  try {
    const payload = jwt.verify(token, getJwtSecret()) as JwtPayload;
    req.user = { id: payload.userId, email: payload.email };
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized', request_id: res.locals.request_id });
  }
}