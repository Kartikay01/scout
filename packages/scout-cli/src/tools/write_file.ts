import * as fs from 'fs';
import * as path from 'path';
import { loadConfig } from '../config.js';

export const definition = {
  name: 'write_file',
  description: 'Write content to a file at the given path',
  input_schema: {
    type: 'object' as const,
    properties: {
      path: {
        type: 'string',
        description: 'Path to write to (relative to working directory)',
      },
      content: {
        type: 'string',
        description: 'Content to write',
      },
    },
    required: ['path', 'content'],
  },
};

export async function execute(input: unknown): Promise<string> {
  const { path: filePath, content } = input as { path: string; content: string };
  const config = loadConfig();

  const resolved = path.resolve(config.workDir, filePath);
  if (!resolved.startsWith(config.workDir)) {
    return 'Error: Access denied — path is outside the working directory';
  }

  try {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, content, 'utf-8');
    return `Written ${Buffer.byteLength(content, 'utf-8')} bytes to ${filePath}`;
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    return `Error writing file: ${e.message}`;
  }
}