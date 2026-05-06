export interface Config {
    anthropicApiKey: string;
    serverUrl: string;
    serverToken: string | null;
    maxSteps: number;
    workDir: string;
}
export declare function loadConfig(requireApiKey?: boolean): Config;
export declare function saveToken(token: string): void;
