"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OUT_OF_CREDIT_CODE = void 0;
exports.checkCredits = checkCredits;
const db_1 = require("./db");
exports.OUT_OF_CREDIT_CODE = 402;
function checkCredits(userId) {
    const user = (0, db_1.getUserById)(userId);
    if (!user) {
        // Unknown user — deny by default
        return { allowed: false, remaining: 0 };
    }
    const used = (0, db_1.getDailyTokensUsed)(userId);
    const remaining = Math.max(0, user.daily_token_budget - used);
    return {
        allowed: remaining > 0,
        remaining,
    };
}
//# sourceMappingURL=credits.js.map