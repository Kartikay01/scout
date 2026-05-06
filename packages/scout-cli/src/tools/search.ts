import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { loadConfig } from '../config.js';

const MAX_RESULTS = 50;

export const definition = {
  name: 'search',
  description: 'Search for a text pattern in files within a directory',
  input_schema: {
    type: 'object' as const,
    properties: {
      pattern: {
        type: 'string',
        description: 'Text pattern to search for',
      },
      directory: {
        type: 'string',
        description: 'Directory to search in (relative to working directory)',
      },
    },
    required: ['pattern', 'directory'],
  },
};

function manualSearch(
  pattern: string,
  dir: string,
  results: string[]
): void {
  if (results.length >= MAX_RESULTS) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (results.length >= MAX_RESULTS) break;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      manualSearch(pattern, full, results);
    } else if (entry.isFile()) {
      try {
        const content = fs.readFileSync(full, 'utf-8');
        const lines = content.split('\n');
        lines.forEach((line, i) => {
          if (results.length >= MAX_RESULTS) return;
          if (line.includes(pattern)) {
            results.push(`${full}:${i + 1}: ${line.trim()}`);
          }
        });
      } catch {
        // skip binary or unreadable files
      }
    }
  }
}

export async function execute(input: unknown): Promise<string> {
  const { pattern, directory } = input as { pattern: string; directory: string };
  const config = loadConfig();

  const resolved = path.resolve(config.workDir, directory);
  if (!resolved.startsWith(config.workDir)) {
    return 'Error: Access denied — path is outside the working directory';
  }

  // try ripgrep first
  const rg = spawnSync('rg', ['--line-number', '--no-heading', pattern, resolved], {
    encoding: 'utf-8',
    maxBuffer: 1024 * 1024 * 10,
  });

  if (rg.error) {
    // rg not found — fall back to manual search
    const results: string[] = [];
    manualSearch(pattern, resolved, results);
    if (results.length === 0) return 'No matches found';
    return results.slice(0, MAX_RESULTS).join('\n');
  }

  if (rg.status !== 0 && !rg.stdout) return 'No matches found';

  const lines = rg.stdout.trim().split('\n').filter(Boolean);
  if (lines.length === 0) return 'No matches found';

  return lines.slice(0, MAX_RESULTS).join('\n') +
    (lines.length > MAX_RESULTS ? `\n[truncated — showing ${MAX_RESULTS} of ${lines.length} matches]` : '');
}