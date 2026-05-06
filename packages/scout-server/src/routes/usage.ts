import { Router } from 'express';
import { getUsageLast7Days, getEventCountByUser } from '../db';
import { verifyJWT } from '../middleware/auth';

export const usageRouter: Router = Router();

// Pricing constants — update here for a zero-migration price change (see DECISIONS.md)
const INPUT_COST_PER_M = 3.0;   // USD per million input tokens
const OUTPUT_COST_PER_M = 15.0; // USD per million output tokens

function calcCost(tokensIn: number, tokensOut: number): number {
  return (tokensIn / 1_000_000) * INPUT_COST_PER_M +
         (tokensOut / 1_000_000) * OUTPUT_COST_PER_M;
}

// GET /usage
usageRouter.get('/', verifyJWT, (req, res) => {
  const userId = req.user!.id;
  const rawDays = getUsageLast7Days(userId);

  // Debug logging
  const eventCount = getEventCountByUser(userId);
  
  process.stdout.write(JSON.stringify({
    ts: new Date().toISOString(),
    level: 'debug',
    message: 'usage_endpoint_called',
    user_id: userId,
    event_count: eventCount,
    days_returned: rawDays.length,
    days_data: rawDays,
  }) + '\n');

  const days = rawDays.map((d) => ({
    date: d.date,
    tokens_in: d.tokens_in,
    tokens_out: d.tokens_out,
    cost_usd: parseFloat(calcCost(d.tokens_in, d.tokens_out).toFixed(6)),
  }));

  const totals = days.reduce(
    (acc, d) => ({
      tokens_in: acc.tokens_in + d.tokens_in,
      tokens_out: acc.tokens_out + d.tokens_out,
      cost_usd: acc.cost_usd + d.cost_usd,
    }),
    { tokens_in: 0, tokens_out: 0, cost_usd: 0 },
  );

  totals.cost_usd = parseFloat(totals.cost_usd.toFixed(6));

  res.status(200).json({ days, totals });
});

export default usageRouter;