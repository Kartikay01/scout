#!/usr/bin/env node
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const commander_1 = require("commander");
const readline = __importStar(require("readline"));
const chalk_1 = __importDefault(require("chalk"));
const uuid_1 = require("uuid");
const config_js_1 = require("./config.js");
const db_js_1 = require("./db.js");
const sync_js_1 = require("./sync.js");
const agent_js_1 = require("./agent.js");
const program = new commander_1.Command();
program
    .name('scout')
    .description('Agentic file assistant')
    .version('0.1.0');
async function askQuestion(question) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });
    return new Promise((resolve) => {
        rl.question(question, (answer) => {
            rl.close();
            resolve(answer.trim());
        });
    });
}
async function authenticate(action) {
    const config = (0, config_js_1.loadConfig)(false);
    const email = await askQuestion('Email: ');
    const password = await askQuestion('Password: ');
    const res = await fetch(`${config.serverUrl}/auth/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
    });
    const body = await res.json();
    if (!res.ok) {
        throw new Error(body.error || `Server ${action} failed with ${res.status}`);
    }
    if (!body.token) {
        throw new Error('Server did not return a token');
    }
    (0, config_js_1.saveToken)(body.token);
    console.log(chalk_1.default.green(`Server token saved to ~/.scout/config.json`));
}
program
    .command('register')
    .description('Register with the Scout server and save a server token')
    .action(async () => {
    try {
        await authenticate('register');
    }
    catch (err) {
        const e = err;
        console.error(chalk_1.default.red(`Error: ${e.message}`));
        process.exit(1);
    }
});
program
    .command('login')
    .description('Login to the Scout server and save a server token')
    .action(async () => {
    try {
        await authenticate('login');
    }
    catch (err) {
        const e = err;
        console.error(chalk_1.default.red(`Error: ${e.message}`));
        process.exit(1);
    }
});
// one-shot command: scout "<prompt>"
program
    .argument('[prompt]', 'prompt to run')
    .action(async (prompt) => {
    if (!prompt) {
        program.help();
        return;
    }
    try {
        const config = (0, config_js_1.loadConfig)();
        (0, db_js_1.initDb)();
        const sessionId = (0, uuid_1.v4)();
        (0, db_js_1.createSession)(sessionId);
        (0, db_js_1.insertEvent)({
            id: (0, uuid_1.v4)(),
            session_id: sessionId,
            type: 'user_message',
            payload: JSON.stringify({ content: prompt }),
            tokens_in: 0,
            tokens_out: 0,
            created_at: Date.now(),
            synced: 0,
        });
        await (0, agent_js_1.runAgent)(prompt, sessionId, config);
        await (0, sync_js_1.syncToServer)(config);
        process.exit(0);
    }
    catch (err) {
        const e = err;
        console.error(chalk_1.default.red(`Error: ${e.message}`));
        process.exit(1);
    }
});
// interactive command: scout chat
program
    .command('chat')
    .description('Start an interactive chat session')
    .action(async () => {
    try {
        const config = (0, config_js_1.loadConfig)();
        (0, db_js_1.initDb)();
        const sessionId = (0, uuid_1.v4)();
        (0, db_js_1.createSession)(sessionId);
        console.log(chalk_1.default.green("Scout chat started. Type 'exit' to quit.\n"));
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
        });
        const askQuestion = (q) => new Promise((resolve) => rl.question(q, resolve));
        while (true) {
            const input = await askQuestion(chalk_1.default.bold('> '));
            if (input.trim().toLowerCase() === 'exit') {
                await (0, sync_js_1.syncToServer)(config);
                rl.close();
                process.exit(0);
            }
            if (!input.trim())
                continue;
            (0, db_js_1.insertEvent)({
                id: (0, uuid_1.v4)(),
                session_id: sessionId,
                type: 'user_message',
                payload: JSON.stringify({ content: input }),
                tokens_in: 0,
                tokens_out: 0,
                created_at: Date.now(),
                synced: 0,
            });
            try {
                await (0, agent_js_1.runAgent)(input, sessionId, config);
                await (0, sync_js_1.syncToServer)(config);
            }
            catch (err) {
                const e = err;
                console.error(chalk_1.default.red(`Error: ${e.message}`));
            }
            console.log();
        }
    }
    catch (err) {
        const e = err;
        console.error(chalk_1.default.red(`Error: ${e.message}`));
        process.exit(1);
    }
});
program.parse();
//# sourceMappingURL=index.js.map