#!/usr/bin/env node
import { Command } from 'commander';
import * as readline from 'readline';
import chalk from 'chalk';
import { v4 as uuidv4 } from 'uuid';
import { loadConfig, saveToken } from './config.js';
import { initDb, createSession, insertEvent } from './db.js';
import { syncToServer } from './sync.js';
import { runAgent } from './agent.js';

const program = new Command();

program
  .name('scout')
  .description('Agentic file assistant')
  .version('0.1.0');

async function askQuestion(question: string): Promise<string> {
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

async function authenticate(action: 'register' | 'login'): Promise<void> {
  const config = loadConfig(false);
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

  saveToken(body.token);
  console.log(chalk.green(`Server token saved to ~/.scout/config.json`));
}

program
  .command('register')
  .description('Register with the Scout server and save a server token')
  .action(async () => {
    try {
      await authenticate('register');
    } catch (err: unknown) {
      const e = err as Error;
      console.error(chalk.red(`Error: ${e.message}`));
      process.exit(1);
    }
  });

program
  .command('login')
  .description('Login to the Scout server and save a server token')
  .action(async () => {
    try {
      await authenticate('login');
    } catch (err: unknown) {
      const e = err as Error;
      console.error(chalk.red(`Error: ${e.message}`));
      process.exit(1);
    }
  });

// one-shot command: scout "<prompt>"
program
  .argument('[prompt]', 'prompt to run')
  .action(async (prompt: string | undefined) => {
    if (!prompt) {
      program.help();
      return;
    }

    try {
      const config = loadConfig();
      initDb();

      const sessionId = uuidv4();
      createSession(sessionId);

      insertEvent({
        id: uuidv4(),
        session_id: sessionId,
        type: 'user_message',
        payload: JSON.stringify({ content: prompt }),
        tokens_in: 0,
        tokens_out: 0,
        created_at: Date.now(),
        synced: 0,
      });

      await runAgent(prompt, sessionId, config);
      await syncToServer(config);
      process.exit(0);
    } catch (err: unknown) {
      const e = err as Error;
      console.error(chalk.red(`Error: ${e.message}`));
      process.exit(1);
    }
  });

// interactive command: scout chat
program
  .command('chat')
  .description('Start an interactive chat session')
  .action(async () => {
    try {
      const config = loadConfig();
      initDb();

      const sessionId = uuidv4();
      createSession(sessionId);

      console.log(chalk.green("Scout chat started. Type 'exit' to quit.\n"));

      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });

      const askQuestion = (q: string): Promise<string> =>
        new Promise((resolve) => rl.question(q, resolve));

      while (true) {
        const input = await askQuestion(chalk.bold('> '));

        if (input.trim().toLowerCase() === 'exit') {
          await syncToServer(config);
          rl.close();
          process.exit(0);
        }

        if (!input.trim()) continue;

        insertEvent({
          id: uuidv4(),
          session_id: sessionId,
          type: 'user_message',
          payload: JSON.stringify({ content: input }),
          tokens_in: 0,
          tokens_out: 0,
          created_at: Date.now(),
          synced: 0,
        });

        try {
          await runAgent(input, sessionId, config);
          await syncToServer(config);
        } catch (err: unknown) {
          const e = err as Error;
          console.error(chalk.red(`Error: ${e.message}`));
        }

        console.log();
      }
    } catch (err: unknown) {
      const e = err as Error;
      console.error(chalk.red(`Error: ${e.message}`));
      process.exit(1);
    }
  });

program.parse();