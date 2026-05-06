import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';
import * as readFile from './read_file.js';
import * as writeFile from './write_file.js';
import * as listDir from './list_dir.js';
import * as search from './search.js';
import * as runCommand from './run_command.js';

export const ALL_TOOLS: ChatCompletionTool[] = [
  { type: 'function', function: { name: readFile.definition.name, description: readFile.definition.description, parameters: readFile.definition.input_schema } },
  { type: 'function', function: { name: writeFile.definition.name, description: writeFile.definition.description, parameters: writeFile.definition.input_schema } },
  { type: 'function', function: { name: listDir.definition.name, description: listDir.definition.description, parameters: listDir.definition.input_schema } },
  { type: 'function', function: { name: search.definition.name, description: search.definition.description, parameters: search.definition.input_schema } },
  { type: 'function', function: { name: runCommand.definition.name, description: runCommand.definition.description, parameters: runCommand.definition.input_schema } },
];

const toolMap: Record<string, (input: unknown) => Promise<string>> = {
  read_file: readFile.execute,
  write_file: writeFile.execute,
  list_dir: listDir.execute,
  search: search.execute,
  run_command: runCommand.execute,
};

export async function executeTool(name: string, input: unknown): Promise<string> {
  const handler = toolMap[name];
  if (!handler) return `Error: unknown tool "${name}"`;
  try {
    return await handler(input);
  } catch (err: unknown) {
    return `Error executing tool ${name}: ${(err as Error).message}`;
  }
}