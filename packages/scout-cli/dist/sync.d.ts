import type { Config } from './config.js';
export declare class OutOfCreditsError extends Error {
    constructor();
}
export declare function syncToServer(config: Config): Promise<void>;
