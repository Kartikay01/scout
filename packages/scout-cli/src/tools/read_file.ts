import * as fs from 'fs';
import * as path from 'path';
import { loadConfig } from '../config.js';

const MAX_CHARS = 50_000;

export const definition = {
  name: 'read_file',
  description: 'Read the contents of a file at the given path',
  input_schema: {
    type: 'object' as const,
    properties: {
      path: {
        type: 'string',
        description: 'Path to the file to read (relative to working directory)',
      },
    },
    required: ['path'],
  },
};

export async function execute(input: unknown): Promise<string> {
  const { path: filePath } = input as { path: string };
  const config = loadConfig();

  const resolved = path.resolve(config.workDir, filePath);
  if (!resolved.startsWith(config.workDir)) {
    return 'Error: Access denied — path is outside the working directory';
  }

  try {
    const content = fs.readFileSync(resolved, 'utf-8');
    if (content.length > MAX_CHARS) {
      return content.slice(0, MAX_CHARS) + '\n[truncated — file exceeds 50,000 chars]';
    }
    return content;
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') return `Error: file not found: ${filePath}`;
    if (e.code === 'EISDIR') return `Error: path is a directory, not a file: ${filePath}`;
    return `Error reading file: ${e.message}`;
  }
}