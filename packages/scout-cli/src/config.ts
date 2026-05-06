import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface Config {
  anthropicApiKey: string;
  serverUrl: string;
  serverToken: string | null;
  maxSteps: number;
  workDir: string;
}

const SCOUT_DIR = path.join(os.homedir(), '.scout');
const CONFIG_FILE = path.join(SCOUT_DIR, 'config.json');

function readConfigFile(): Partial<Config> {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch {
    // ignore malformed config file
  }
  return {};
}

export function loadConfig(requireApiKey = true): Config {
  const file = readConfigFile();

  const anthropicApiKey =
    process.env.OPENAI_API_KEY ??
    process.env.ANTHROPIC_API_KEY ??  // keep as fallback
    file.anthropicApiKey ??
    '';

  if (requireApiKey && !anthropicApiKey) {
    throw new Error(
      'Missing API key. Set OPENAI_API_KEY env var or add anthropicApiKey to ~/.scout/config.json'
    );
  }

  return {
    anthropicApiKey,
    serverUrl:
      process.env.SCOUT_SERVER_URL ?? file.serverUrl ?? 'http://localhost:3001',
    serverToken: process.env.SCOUT_TOKEN ?? file.serverToken ?? null,
    maxSteps: parseInt(process.env.SCOUT_MAX_STEPS ?? '20', 10),
    workDir: process.env.SCOUT_WORK_DIR ?? process.cwd(),
  };
}

export function saveToken(token: string): void {
  const file = readConfigFile();
  if (!fs.existsSync(SCOUT_DIR)) {
    fs.mkdirSync(SCOUT_DIR, { recursive: true });
  }
  fs.writeFileSync(
    CONFIG_FILE,
    JSON.stringify({ ...file, serverToken: token }, null, 2),
    { mode: 0o600 }
  );
}