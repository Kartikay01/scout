"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.llmCircuitBreaker = exports.CircuitBreaker = exports.CircuitOpenError = exports.NonRetryableError = exports.RetryableError = exports.TOTAL_REQUEST_BUDGET_MS = exports.STREAM_IDLE_TIMEOUT_MS = exports.FIRST_BYTE_TIMEOUT_MS = exports.CONNECT_TIMEOUT_MS = void 0;
exports.withRetry = withRetry;
exports.detectLoop = detectLoop;
const chalk_1 = __importDefault(require("chalk"));
// ─── Timeouts ───────────────────────────────────────────────────────────────
exports.CONNECT_TIMEOUT_MS = 10_000;
exports.FIRST_BYTE_TIMEOUT_MS = 30_000;
exports.STREAM_IDLE_TIMEOUT_MS = 60_000;
exports.TOTAL_REQUEST_BUDGET_MS = 120_000;
// ─── Retry Policy ───────────────────────────────────────────────────────────
class RetryableError extends Error {
    statusCode;
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        this.name = 'RetryableError';
    }
}
exports.RetryableError = RetryableError;
class NonRetryableError extends Error {
    constructor(message) {
        super(message);
        this.name = 'NonRetryableError';
    }
}
exports.NonRetryableError = NonRetryableError;
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
function jitter(ms) {
    // ±20% jitter
    return ms * (0.8 + Math.random() * 0.4);
}
async function withRetry(fn, options) {
    const { maxAttempts, useJitter = false, label = 'request' } = options;
    let lastError = new Error('Unknown error');
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await fn();
        }
        catch (err) {
            const e = err;
            lastError = e;
            const isLast = attempt === maxAttempts;
            if (isLast)
                break;
            // ── 429 Rate Limited ──────────────────────────────────────────────────
            if (e.status === 429) {
                const delays = [1000, 2000, 4000, 8000];
                const base = delays[attempt - 1] ?? 8000;
                const wait = useJitter ? jitter(base) : base;
                console.log(chalk_1.default.yellow(`Rate limited. Retrying ${label} in ${Math.round(wait / 1000)}s... (attempt ${attempt}/${maxAttempts})`));
                await sleep(wait);
                continue;
            }
            // ── 529 Overloaded (Anthropic-specific) ───────────────────────────────
            if (e.status === 529) {
                console.log(chalk_1.default.yellow(`API overloaded. Retrying in 5s... (attempt ${attempt}/${maxAttempts})`));
                await sleep(5_000);
                continue;
            }
            // ── 5xx Server Errors ─────────────────────────────────────────────────
            if (e.status !== undefined && e.status >= 500 && e.status < 600) {
                if (e.message?.toLowerCase().includes('invalid_request')) {
                    throw new NonRetryableError(`Non-retryable server error: ${e.message}`);
                }
                console.log(chalk_1.default.yellow(`Server error (${e.status}). Retrying in 2s... (attempt ${attempt}/${maxAttempts})`));
                await sleep(2_000);
                continue;
            }
            // ── Network errors ────────────────────────────────────────────────────
            if (['ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'ECONNREFUSED'].includes(e.code ?? '')) {
                console.log(chalk_1.default.yellow(`Network error (${e.code}). Retrying in 1s... (attempt ${attempt}/${maxAttempts})`));
                await sleep(1_000);
                continue;
            }
            // ── Streaming disconnect ──────────────────────────────────────────────
            if (e.message?.includes('stream') || e.message?.includes('disconnect')) {
                if (attempt === 1) {
                    console.log(chalk_1.default.yellow(`Stream disconnected. Retrying request...`));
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
class CircuitOpenError extends Error {
    retryInMs;
    constructor(retryInMs) {
        super(`Claude API is unavailable. Scout is paused. Will retry in ${Math.round(retryInMs / 1000)}s.`);
        this.retryInMs = retryInMs;
        this.name = 'CircuitOpenError';
    }
}
exports.CircuitOpenError = CircuitOpenError;
class CircuitBreaker {
    state = 'CLOSED';
    failureCount = 0;
    successCount = 0;
    openedAt = null;
    config;
    constructor(config) {
        this.config = config;
    }
    async execute(fn) {
        if (this.state === 'OPEN') {
            const elapsed = Date.now() - (this.openedAt ?? 0);
            const remaining = this.config.openDurationMs - elapsed;
            if (remaining > 0) {
                console.log(chalk_1.default.red(`Claude API is unavailable. Scout is paused. Will retry in ${Math.round(remaining / 1000)}s.`));
                throw new CircuitOpenError(remaining);
            }
            // transition to HALF_OPEN to probe
            this.state = 'HALF_OPEN';
            this.successCount = 0;
            console.log(chalk_1.default.yellow('Circuit half-open: probing API...'));
        }
        try {
            const result = await fn();
            this.onSuccess();
            return result;
        }
        catch (err) {
            this.onFailure();
            throw err;
        }
    }
    onSuccess() {
        if (this.state === 'HALF_OPEN') {
            this.successCount++;
            if (this.successCount >= this.config.successThreshold) {
                this.state = 'CLOSED';
                this.failureCount = 0;
                this.openedAt = null;
                console.log(chalk_1.default.green('Circuit closed: API is healthy again.'));
            }
        }
        else {
            this.failureCount = 0;
        }
    }
    onFailure() {
        this.failureCount++;
        if (this.state === 'HALF_OPEN') {
            // probe failed — reopen
            this.state = 'OPEN';
            this.openedAt = Date.now();
            console.log(chalk_1.default.red('Circuit reopened: probe failed.'));
            return;
        }
        if (this.failureCount >= this.config.failureThreshold) {
            this.state = 'OPEN';
            this.openedAt = Date.now();
            console.log(chalk_1.default.red(`Circuit opened after ${this.failureCount} failures. Pausing for ${this.config.openDurationMs / 1000}s.`));
        }
    }
    getState() {
        return this.state;
    }
}
exports.CircuitBreaker = CircuitBreaker;
exports.llmCircuitBreaker = new CircuitBreaker({
    failureThreshold: 5,
    successThreshold: 2,
    openDurationMs: 60_000,
});
// ─── Loop Detection ──────────────────────────────────────────────────────────
function detectLoop(recentToolCalls) {
    if (recentToolCalls.length < 6)
        return false;
    const last6 = recentToolCalls.slice(-6);
    const counts = last6.reduce((acc, sig) => {
        acc[sig] = (acc[sig] ?? 0) + 1;
        return acc;
    }, {});
    return Object.values(counts).some((c) => c >= 3);
}
//# sourceMappingURL=resilience.js.map