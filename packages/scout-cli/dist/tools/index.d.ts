import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';
export declare const ALL_TOOLS: ChatCompletionTool[];
export declare function executeTool(name: string, input: unknown): Promise<string>;
