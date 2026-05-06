export interface UserRow {
    id: string;
    email: string;
    password_hash: string;
    daily_token_budget: number;
    created_at: number;
}
export interface SessionRow {
    id: string;
    user_id: string;
    status: 'active' | 'complete' | 'error';
    created_at: number;
}
export interface ServerEventRow {
    id: string;
    session_id: string;
    user_id: string;
    type: string;
    payload: string;
    tokens_in: number;
    tokens_out: number;
    created_at: number;
    received_at: number;
}
export interface UsageByDay {
    date: string;
    tokens_in: number;
    tokens_out: number;
}
export declare function initDb(): void;
export declare function createUser(email: string, passwordHash: string): UserRow;
export declare function getUserByEmail(email: string): UserRow | undefined;
export declare function getUserById(id: string): UserRow | undefined;
export declare function createSession(id: string, userId: string): void;
export declare function getSessionsByUser(userId: string): SessionRow[];
export declare function getSessionById(id: string): SessionRow | undefined;
export declare function insertEvent(event: ServerEventRow): void;
export declare function getEventsBySession(sessionId: string): ServerEventRow[];
export declare function getDailyTokensUsed(userId: string): number;
export declare function addCreditLedgerEntry(userId: string, sessionId: string, deltaTokens: number): void;
export declare function getUsageLast7Days(userId: string): UsageByDay[];
