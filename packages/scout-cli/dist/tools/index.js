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
exports.ALL_TOOLS = void 0;
exports.executeTool = executeTool;
const readFile = __importStar(require("./read_file.js"));
const writeFile = __importStar(require("./write_file.js"));
const listDir = __importStar(require("./list_dir.js"));
const search = __importStar(require("./search.js"));
const runCommand = __importStar(require("./run_command.js"));
exports.ALL_TOOLS = [
    { type: 'function', function: { name: readFile.definition.name, description: readFile.definition.description, parameters: readFile.definition.input_schema } },
    { type: 'function', function: { name: writeFile.definition.name, description: writeFile.definition.description, parameters: writeFile.definition.input_schema } },
    { type: 'function', function: { name: listDir.definition.name, description: listDir.definition.description, parameters: listDir.definition.input_schema } },
    { type: 'function', function: { name: search.definition.name, description: search.definition.description, parameters: search.definition.input_schema } },
    { type: 'function', function: { name: runCommand.definition.name, description: runCommand.definition.description, parameters: runCommand.definition.input_schema } },
];
const toolMap = {
    read_file: readFile.execute,
    write_file: writeFile.execute,
    list_dir: listDir.execute,
    search: search.execute,
    run_command: runCommand.execute,
};
async function executeTool(name, input) {
    const handler = toolMap[name];
    if (!handler)
        return `Error: unknown tool "${name}"`;
    try {
        return await handler(input);
    }
    catch (err) {
        return `Error executing tool ${name}: ${err.message}`;
    }
}
//# sourceMappingURL=index.js.map