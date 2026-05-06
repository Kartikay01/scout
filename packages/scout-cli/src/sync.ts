import chalk from 'chalk';
import { getPendingEvents, markSynced, EventRow } from './db.js';
import type { Config } from './config.js';

export class OutOfCreditsError extends Error {
  constructor() {
    super('Out of credits');
    this.name = 'OutOfCreditsError';
  }
}

async function ensureServerSession(sessionId: string, config: Config): Promise<boolean> {
  const res = await fetch(`${config.serverUrl}/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.serverToken}`,
    },
    body: JSON.stringify({ id: sessionId }),
  });

  if (res.ok) return true;
  if (res.status === 409) return true;

  console.warn(
    chalk.yellow(
      `Sync warning: failed to create remote session ${sessionId}: ${res.status}`
    )
  );
  return false;
}

export async function syncToServer(config: Config): Promise<void> {
  const pending = getPendingEvents();
  if (pending.length === 0) return;

  if (!config.serverToken || !config.serverUrl) {
    console.warn(
      chalk.yellow(
        'Sync disabled: serverToken missing or server URL unavailable. Run `scout login` or set SCOUT_TOKEN to enable remote sync.'
      )
    );
    return;
  }

  // group by session
  const bySession = pending.reduce<Record<string, EventRow[]>>((acc, e) => {
    if (!acc[e.session_id]) acc[e.session_id] = [];
    acc[e.session_id].push(e);
    return acc;
  }, {});

  for (const [sessionId, events] of Object.entries(bySession)) {
    try {
      const created = await ensureServerSession(sessionId, config);
      if (!created) continue;

      const res = await fetch(
        `${config.serverUrl}/sessions/${sessionId}/events`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.serverToken}`,
          },
          body: JSON.stringify({
            events: events.map((event) => {
              let parsedPayload: unknown = event.payload;
              try {
                parsedPayload = JSON.parse(event.payload);
              } catch {
                // keep raw payload string if parsing fails
              }

              return {
                id: event.id,
                type: event.type,
                payload: parsedPayload,
                tokens_in: event.tokens_in,
                tokens_out: event.tokens_out,
                created_at: event.created_at,
              };
            }),
          }),
        }
      );

      if (res.status === 402) {
        console.log(chalk.red('\nOut of credits. Usage will not be tracked further.'));
        throw new OutOfCreditsError();
      }

      if (res.ok) {
        markSynced(events.map((e) => e.id));
      } else {
        console.warn(
          chalk.yellow(`Sync warning: server returned ${res.status} for session ${sessionId}`)
        );
      }
    } catch (err) {
      if (err instanceof OutOfCreditsError) throw err;
      // network errors must not crash the CLI
      console.warn(chalk.yellow('Sync skipped: server unreachable'));
    }
  }
}