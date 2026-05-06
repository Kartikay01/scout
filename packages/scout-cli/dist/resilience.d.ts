export declare const CONNECT_TIMEOUT_MS = 10000;
export declare const FIRST_BYTE_TIMEOUT_MS = 30000;
export declare const STREAM_IDLE_TIMEOUT_MS = 60000;
export declare const TOTAL_REQUEST_BUDGET_MS = 120000;
export declare class RetryableError extends Error {
    readonly statusCode?: number | undefined;
    constructor(message: string, statusCode?: number | undefined);
}
export declare class NonRetryableError extends Error {
    constructor(message: string);
}
interface RetryOptions {
    maxAttempts: number;
    delayMs: number | number[];
    useJitter?: boolean;
    label?: string;
}
export declare function withRetry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T>;
type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';
interface CircuitBreakerConfig {
    failureThreshold: number;
    successThreshold: number;
    openDurationMs: number;
}
export declare class CircuitOpenError extends Error {
    readonly retryInMs: number;
    constructor(retryInMs: number);
}
export declare class CircuitBreaker {
    private state;
    private failureCount;
    private successCount;
    private openedAt;
    private readonly config;
    constructor(config: CircuitBreakerConfig);
    execute<T>(fn: () => Promise<T>): Promise<T>;
    private onSuccess;
    private onFailure;
    getState(): CircuitState;
}
export declare const llmCircuitBreaker: CircuitBreaker;
export declare function detectLoop(recentToolCalls: string[]): boolean;
export {};
