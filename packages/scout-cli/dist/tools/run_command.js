"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.definition = void 0;
exports.execute = execute;
exports.definition = {
    name: 'run_command',
    description: 'Run a shell command',
    input_schema: {
        type: 'object',
        properties: {
            command: {
                type: 'string',
                description: 'Command to run',
            },
            args: {
                type: 'array',
                items: { type: 'string' },
                description: 'Arguments to pass to the command',
            },
        },
        required: ['command'],
    },
};
async function execute(input) {
    const { command, args = [] } = input;
    return (`run_command is disabled in this build.\n` +
        `Attempted: ${command} ${args.join(' ')}\n` +
        `To enable, add an allowlist to ~/.scout/config.json.`);
}
//# sourceMappingURL=run_command.js.map