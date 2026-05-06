export const definition = {
  name: 'run_command',
  description: 'Run a shell command',
  input_schema: {
    type: 'object' as const,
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

export async function execute(input: unknown): Promise<string> {
  const { command, args = [] } = input as { command: string; args?: string[] };
  return (
    `run_command is disabled in this build.\n` +
    `Attempted: ${command} ${args.join(' ')}\n` +
    `To enable, add an allowlist to ~/.scout/config.json.`
  );
}