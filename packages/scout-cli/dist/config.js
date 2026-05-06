"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadConfig = loadConfig;
exports.saveToken = saveToken;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const os = __importStar(require("os"));
const SCOUT_DIR = path.join(os.homedir(), '.scout');
const CONFIG_FILE = path.join(SCOUT_DIR, 'config.json');
function readConfigFile() {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
            return JSON.parse(raw);
        }
    }
    catch {
        // ignore malformed config file
    }
    return {};
}
function loadConfig(requireApiKey = true) {
    const file = readConfigFile();
    const anthropicApiKey = process.env.OPENAI_API_KEY ??
        process.env.ANTHROPIC_API_KEY ?? // keep as fallback
        file.anthropicApiKey ??
        '';
    if (requireApiKey && !anthropicApiKey) {
        throw new Error('Missing API key. Set OPENAI_API_KEY env var or add anthropicApiKey to ~/.scout/config.json');
    }
    return {
        anthropicApiKey,
        serverUrl: process.env.SCOUT_SERVER_URL ?? file.serverUrl ?? 'http://localhost:3001',
        serverToken: process.env.SCOUT_TOKEN ?? file.serverToken ?? null,
        maxSteps: parseInt(process.env.SCOUT_MAX_STEPS ?? '20', 10),
        workDir: process.env.SCOUT_WORK_DIR ?? process.cwd(),
    };
}
function saveToken(token) {
    const file = readConfigFile();
    if (!fs.existsSync(SCOUT_DIR)) {
        fs.mkdirSync(SCOUT_DIR, { recursive: true });
    }
    fs.writeFileSync(CONFIG_FILE, JSON.stringify({ ...file, serverToken: token }, null, 2), { mode: 0o600 });
}
//# sourceMappingURL=config.js.map