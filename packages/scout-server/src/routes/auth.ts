import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { createUser, getUserByEmail } from '../db';
import { signToken } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

export const authRouter: Router = Router();

const BCRYPT_ROUNDS = 12;

const registerSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(8),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().email(),
    password: z.string(),
  })
  .strict();

// POST /auth/register
authRouter.post('/register', validateBody(registerSchema), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof registerSchema>;

  const existing = getUserByEmail(email);
  if (existing) {
    res.status(409).json({ error: 'Email already registered', request_id: res.locals.request_id });
    return;
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = createUser(email, passwordHash);
  const token = signToken(user.id, user.email);

  res.status(201).json({ userId: user.id, token });
});

// POST /auth/login
authRouter.post('/login', validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;

  const user = getUserByEmail(email);
  // Run bcrypt even on missing user to avoid timing-based email enumeration
  const hashToCompare = user?.password_hash ?? '$2b$12$invalidhashpadding000000000000000000000000000000000000000';
  const match = await bcrypt.compare(password, hashToCompare);

  if (!user || !match) {
    res.status(401).json({ error: 'Invalid credentials', request_id: res.locals.request_id });
    return;
  }

  const token = signToken(user.id, user.email);
  res.status(200).json({ userId: user.id, token });
});

export default authRouter;