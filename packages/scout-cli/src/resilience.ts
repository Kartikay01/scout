import chalk from 'chalk';

// ─── Timeouts ───────────────────────────────────────────────────────────────

export const CONNECT_TIMEOUT_MS = 10_000;
export const FIRST_BYTE_TIMEOUT_MS = 30_000;
export const STREAM_IDLE_TIMEOUT_MS = 60_000;
export const TOTAL_REQUEST_BUDGET_MS = 120_000;

// ─── Retry Policy ───────────────────────────────────────────────────────────

export class RetryableError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = 'RetryableError';
  }
}

export class NonRetryableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonRetryableError';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(ms: number): number {
  // ±20% jitter
  return ms * (0.8 + Math.random() * 0.4);
}

interface RetryOptions {
  maxAttempts: number;
  delayMs: number | number[];   // array = per-attempt delays, number = fixed
  useJitter?: boolean;
  label?: string;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions
): Promise<T> {
  const { maxAttempts, useJitter = false, label = 'request' } = options;
  let lastError: Error = new Error('Unknown error');

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      const e = err as Error & { status?: number; code?: string; message: string };
      lastError = e;

      const isLast = attempt === maxAttempts;
      if (isLast) break;

      // ── 429 Rate Limited ──────────────────────────────────────────────────
      if (e.status === 429) {
        const delays = [1000, 2000, 4000, 8000];
        const base = delays[attempt - 1] ?? 8000;
        const wait = useJitter ? jitter(base) : base;
        console.log(chalk.yellow(`Rate limited. Retrying ${label} in ${Math.round(wait / 1000)}s... (attempt ${attempt}/${maxAttempts})`));
        await sleep(wait);
        continue;
      }

      // ── 529 Overloaded (Anthropic-specific) ───────────────────────────────
      if (e.status === 529) {
        console.log(chalk.yellow(`API overloaded. Retrying in 5s... (attempt ${attempt}/${maxAttempts})`));
        await sleep(5_000);
        continue;
      }

      // ── 5xx Server Errors ─────────────────────────────────────────────────
      if (e.status !== undefined && e.status >= 500 && e.status < 600) {
        if (e.message?.toLowerCase().includes('invalid_request')) {
          throw new NonRetryableError(`Non-retryable server error: ${e.message}`);
        }
        console.log(chalk.yellow(`Server error (${e.status}). Retrying in 2s... (attempt ${attempt}/${maxAttempts})`));
        await sleep(2_000);
        continue;
      }

      // ── Network errors ────────────────────────────────────────────────────
      if (['ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'ECONNREFUSED'].includes(e.code ?? '')) {
        console.log(chalk.yellow(`Network error (${e.code}). Retrying in 1s... (attempt ${attempt}/${maxAttempts})`));
        await sleep(1_000);
        continue;
      }

      // ── Streaming disconnect ──────────────────────────────────────────────
      if (e.message?.includes('stream') || e.message?.includes('disconnect')) {
        if (attempt === 1) {
          console.log(chalk.yellow(`Stream disconnected. Retrying request...`));
          await sleep(1_000);
          continue;
        }
        break;
      }

      // ── Malformed / unparseable response ──────────────────────────────────
      if (e.message?.includes('JSON') || e.message?.includes('parse')) {
        throw new NonRetryableError(`Malformed response — not retrying: ${e.message}`);
      }

      // ── Unknown error — do not retry ─────────────────────────────────────
      throw e;
    }
  }

  throw lastError;
}

// ─── Circuit Breaker ─────────────────────────────────────────────────────────

type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

interface CircuitBreakerConfig {
  failureThreshold: number;    // failures before tripping
  successThreshold: number;    // successes in HALF_OPEN to close
  openDurationMs: number;      // how long to stay OPEN
}

export class CircuitOpenError extends Error {
  constructor(public readonly retryInMs: number) {
    super(`Claude API is unavailable. Scout is paused. Will retry in ${Math.round(retryInMs / 1000)}s.`);
    this.name = 'CircuitOpenError';
  }
}

export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private successCount = 0;
  private openedAt: number | null = null;
  private readonly config: CircuitBreakerConfig;

  constructor(config: CircuitBreakerConfig) {
    this.config = config;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      const elapsed = Date.now() - (this.openedAt ?? 0);
      const remaining = this.config.openDurationMs - elapsed;

      if (remaining > 0) {
        console.log(chalk.red(
          `Claude API is unavailable. Scout is paused. Will retry in ${Math.round(remaining / 1000)}s.`
        ));
        throw new CircuitOpenError(remaining);
      }

      // transition to HALF_OPEN to probe
      this.state = 'HALF_OPEN';
      this.successCount = 0;
      console.log(chalk.yellow('Circuit half-open: probing API...'));
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure();
      throw err;
    }
  }

  private onSuccess(): void {
    if (this.state === 'HALF_OPEN') {
      this.successCount++;
      if (this.successCount >= this.config.successThreshold) {
        this.state = 'CLOSED';
        this.failureCount = 0;
        this.openedAt = null;
        console.log(chalk.green('Circuit closed: API is healthy again.'));
      }
    } else {
      this.failureCount = 0;
    }
  }

  private onFailure(): void {
    this.failureCount++;
    if (this.state === 'HALF_OPEN') {
      // probe failed — reopen
      this.state = 'OPEN';
      this.openedAt = Date.now();
      console.log(chalk.red('Circuit reopened: probe failed.'));
      return;
    }
    if (this.failureCount >= this.config.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = Date.now();
      console.log(chalk.red(
        `Circuit opened after ${this.failureCount} failures. Pausing for ${this.config.openDurationMs / 1000}s.`
      ));
    }
  }

  getState(): CircuitState {
    return this.state;
  }
}

export const llmCircuitBreaker = new CircuitBreaker({
  failureThreshold: 5,
  successThreshold: 2,
  openDurationMs: 60_000,
});

// ─── Loop Detection ──────────────────────────────────────────────────────────

export function detectLoop(recentToolCalls: string[]): boolean {
  if (recentToolCalls.length < 6) return false;
  const last6 = recentToolCalls.slice(-6);
  const counts = last6.reduce<Record<string, number>>((acc, sig) => {
    acc[sig] = (acc[sig] ?? 0) + 1;
    return acc;
  }, {});
  return Object.values(counts).some((c) => c >= 3);
}