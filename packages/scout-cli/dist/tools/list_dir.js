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
exports.definition = {
    name: 'list_dir',
    description: 'List files and directories at the given path',
    input_schema: {
        type: 'object',
        properties: {
            path: {
                type: 'string',
                description: 'Directory path to list (relative to working directory)',
            },
        },
        required: ['path'],
    },
};
async function execute(input) {
    const { path: dirPath } = input;
    const config = (0, config_js_1.loadConfig)();
    const resolved = path.resolve(config.workDir, dirPath);
    if (!resolved.startsWith(config.workDir)) {
        return 'Error: Access denied — path is outside the working directory';
    }
    try {
        const entries = fs.readdirSync(resolved, { withFileTypes: true });
        if (entries.length === 0)
            return 'Directory is empty';
        return entries
            .map((e) => `[${e.isDirectory() ? 'dir' : 'file'}] ${e.name}`)
            .join('\n');
    }
    catch (err) {
        const e = err;
        if (e.code === 'ENOENT')
            return `Error: directory not found: ${dirPath}`;
        if (e.code === 'ENOTDIR')
            return `Error: path is not a directory: ${dirPath}`;
        return `Error listing directory: ${e.message}`;
    }
}
//# sourceMappingURL=list_dir.js.map