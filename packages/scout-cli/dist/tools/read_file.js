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
const config_js_1 = require("../config.js");
const MAX_CHARS = 50_000;
exports.definition = {
    name: 'read_file',
    description: 'Read the contents of a file at the given path',
    input_schema: {
        type: 'object',
        properties: {
            path: {
                type: 'string',
                description: 'Path to the file to read (relative to working directory)',
            },
        },
        required: ['path'],
    },
};
async function execute(input) {
    const { path: filePath } = input;
    const config = (0, config_js_1.loadConfig)();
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
    }
    catch (err) {
        const e = err;
        if (e.code === 'ENOENT')
            return `Error: file not found: ${filePath}`;
        if (e.code === 'EISDIR')
            return `Error: path is a directory, not a file: ${filePath}`;
        return `Error reading file: ${e.message}`;
    }
}
//# sourceMappingURL=read_file.js.map