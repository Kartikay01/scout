export interface EventRow {
    id: string;
    session_id: string;
    type: string;
    payload: string;
    tokens_in: number;
    tokens_out: number;
    created_at: number;
    synced: number;
}
export declare function initDb(): void;
export declare function createSession(id: string): void;
export declare function insertEvent(event: EventRow): void;
export declare function markSynced(eventIds: string[]): void;
export declare function getPendingEvents(): EventRow[];
export declare function updateSessionStatus(id: string, status: 'complete' | 'error'): void;
