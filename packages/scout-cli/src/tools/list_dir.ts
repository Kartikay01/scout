import * as fs from 'fs';
import * as path from 'path';
import { loadConfig } from '../config.js';

export const definition = {
  name: 'list_dir',
  description: 'List files and directories at the given path',
  input_schema: {
    type: 'object' as const,
    properties: {
      path: {
        type: 'string',
        description: 'Directory path to list (relative to working directory)',
      },
    },
    required: ['path'],
  },
};

export async function execute(input: unknown): Promise<string> {
  const { path: dirPath } = input as { path: string };
  const config = loadConfig();

  const resolved = path.resolve(config.workDir, dirPath);
  if (!resolved.startsWith(config.workDir)) {
    return 'Error: Access denied — path is outside the working directory';
  }

  try {
    const entries = fs.readdirSync(resolved, { withFileTypes: true });
    if (entries.length === 0) return 'Directory is empty';

    return entries
      .map((e) => `[${e.isDirectory() ? 'dir' : 'file'}] ${e.name}`)
      .join('\n');
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') return `Error: directory not found: ${dirPath}`;
    if (e.code === 'ENOTDIR') return `Error: path is not a directory: ${dirPath}`;
    return `Error listing directory: ${e.message}`;
  }
}