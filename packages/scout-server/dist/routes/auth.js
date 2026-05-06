"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRouter = void 0;
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const db_1 = require("../db");
const auth_1 = require("../middleware/auth");
const validate_1 = require("../middleware/validate");
exports.authRouter = (0, express_1.Router)();
const BCRYPT_ROUNDS = 12;
const registerSchema = zod_1.z
    .object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(8),
})
    .strict();
const loginSchema = zod_1.z
    .object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string(),
})
    .strict();
// POST /auth/register
exports.authRouter.post('/register', (0, validate_1.validateBody)(registerSchema), async (req, res) => {
    const { email, password } = req.body;
    const existing = (0, db_1.getUserByEmail)(email);
    if (existing) {
        res.status(409).json({ error: 'Email already registered', request_id: res.locals.request_id });
        return;
    }
    const passwordHash = await bcryptjs_1.default.hash(password, BCRYPT_ROUNDS);
    const user = (0, db_1.createUser)(email, passwordHash);
    const token = (0, auth_1.signToken)(user.id, user.email);
    res.status(201).json({ userId: user.id, token });
});
// POST /auth/login
exports.authRouter.post('/login', (0, validate_1.validateBody)(loginSchema), async (req, res) => {
    const { email, password } = req.body;
    const user = (0, db_1.getUserByEmail)(email);
    // Run bcrypt even on missing user to avoid timing-based email enumeration
    const hashToCompare = user?.password_hash ?? '$2b$12$invalidhashpadding000000000000000000000000000000000000000';
    const match = await bcryptjs_1.default.compare(password, hashToCompare);
    if (!user || !match) {
        res.status(401).json({ error: 'Invalid credentials', request_id: res.locals.request_id });
        return;
    }
    const token = (0, auth_1.signToken)(user.id, user.email);
    res.status(200).json({ userId: user.id, token });
});
exports.default = exports.authRouter;
//# sourceMappingURL=auth.js.map