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
exports.definition = void 0;
exports.execute = execute;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const child_process_1 = require("child_process");
const config_js_1 = require("../config.js");
const MAX_RESULTS = 50;
exports.definition = {
    name: 'search',
    description: 'Search for a text pattern in files within a directory',
    input_schema: {
        type: 'object',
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
function manualSearch(pattern, dir, results) {
    if (results.length >= MAX_RESULTS)
        return;
    let entries;
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    }
    catch {
        return;
    }
    for (const entry of entries) {
        if (results.length >= MAX_RESULTS)
            break;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'node_modules' || entry.name === '.git')
                continue;
            manualSearch(pattern, full, results);
        }
        else if (entry.isFile()) {
            try {
                const content = fs.readFileSync(full, 'utf-8');
                const lines = content.split('\n');
                lines.forEach((line, i) => {
                    if (results.length >= MAX_RESULTS)
                        return;
                    if (line.includes(pattern)) {
                        results.push(`${full}:${i + 1}: ${line.trim()}`);
                    }
                });
            }
            catch {
                // skip binary or unreadable files
            }
        }
    }
}
async function execute(input) {
    const { pattern, directory } = input;
    const config = (0, config_js_1.loadConfig)();
    const resolved = path.resolve(config.workDir, directory);
    if (!resolved.startsWith(config.workDir)) {
        return 'Error: Access denied — path is outside the working directory';
    }
    // try ripgrep first
    const rg = (0, child_process_1.spawnSync)('rg', ['--line-number', '--no-heading', pattern, resolved], {
        encoding: 'utf-8',
        maxBuffer: 1024 * 1024 * 10,
    });
    if (rg.error) {
        // rg not found — fall back to manual search
        const results = [];
        manualSearch(pattern, resolved, results);
        if (results.length === 0)
            return 'No matches found';
        return results.slice(0, MAX_RESULTS).join('\n');
    }
    if (rg.status !== 0 && !rg.stdout)
        return 'No matches found';
    const lines = rg.stdout.trim().split('\n').filter(Boolean);
    if (lines.length === 0)
        return 'No matches found';
    return lines.slice(0, MAX_RESULTS).join('\n') +
        (lines.length > MAX_RESULTS ? `\n[truncated — showing ${MAX_RESULTS} of ${lines.length} matches]` : '');
}
//# sourceMappingURL=search.js.map