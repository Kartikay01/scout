"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateBody = validateBody;
function validateBody(schema) {
    return (req, res, next) => {
        const result = schema.safeParse(req.body);
        if (!result.success) {
            const err = result.error;
            res.status(400).json({
                error: 'Validation failed',
                issues: err.issues.map((i) => ({
                    path: i.path.join('.'),
                    message: i.message,
                })),
                request_id: res.locals.request_id,
            });
            return;
        }
        // Replace req.body with the parsed (and stripped) data
        req.body = result.data;
        next();
    };
}
//# sourceMappingURL=validate.js.map