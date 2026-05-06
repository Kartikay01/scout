"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.usageRouter = void 0;
const express_1 = require("express");
const db_1 = require("../db");
const auth_1 = require("../middleware/auth");
exports.usageRouter = (0, express_1.Router)();
// Pricing constants — update here for a zero-migration price change (see DECISIONS.md)
const INPUT_COST_PER_M = 3.0; // USD per million input tokens
const OUTPUT_COST_PER_M = 15.0; // USD per million output tokens
function calcCost(tokensIn, tokensOut) {
    return (tokensIn / 1_000_000) * INPUT_COST_PER_M +
        (tokensOut / 1_000_000) * OUTPUT_COST_PER_M;
}
// GET /usage
exports.usageRouter.get('/', auth_1.verifyJWT, (req, res) => {
    const userId = req.user.id;
    const rawDays = (0, db_1.getUsageLast7Days)(userId);
    const days = rawDays.map((d) => ({
        date: d.date,
        tokens_in: d.tokens_in,
        tokens_out: d.tokens_out,
        cost_usd: parseFloat(calcCost(d.tokens_in, d.tokens_out).toFixed(6)),
    }));
    const totals = days.reduce((acc, d) => ({
        tokens_in: acc.tokens_in + d.tokens_in,
        tokens_out: acc.tokens_out + d.tokens_out,
        cost_usd: acc.cost_usd + d.cost_usd,
    }), { tokens_in: 0, tokens_out: 0, cost_usd: 0 });
    totals.cost_usd = parseFloat(totals.cost_usd.toFixed(6));
    res.status(200).json({ days, totals });
});
exports.default = exports.usageRouter;
//# sourceMappingURL=usage.js.map