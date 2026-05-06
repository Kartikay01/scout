import { getDailyTokensUsed, getUserById } from './db';

export const OUT_OF_CREDIT_CODE = 402;

export interface CreditCheck {
  allowed: boolean;
  remaining: number;
}

export function checkCredits(userId: string): CreditCheck {
  const user = getUserById(userId);
  if (!user) {
    // Unknown user — deny by default
    return { allowed: false, remaining: 0 };
  }

  const used = getDailyTokensUsed(userId);
  const remaining = Math.max(0, user.daily_token_budget - used);

  return {
    allowed: remaining > 0,
    remaining,
  };
}