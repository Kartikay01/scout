"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signToken = signToken;
exports.verifyJWT = verifyJWT;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
// Throw at module load time if JWT_SECRET is missing — fast failure beats silent bugs
function getJwtSecret() {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET environment variable is not set');
    }
    return secret;
}
function signToken(userId, email) {
    return jsonwebtoken_1.default.sign({ userId, email }, getJwtSecret(), {
        expiresIn: '7d',
    });
}
function verifyJWT(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Unauthorized', request_id: res.locals.request_id });
        return;
    }
    const token = authHeader.slice(7);
    try {
        const payload = jsonwebtoken_1.default.verify(token, getJwtSecret());
        req.user = { id: payload.userId, email: payload.email };
        next();
    }
    catch {
        res.status(401).json({ error: 'Unauthorized', request_id: res.locals.request_id });
    }
}
//# sourceMappingURL=auth.js.map