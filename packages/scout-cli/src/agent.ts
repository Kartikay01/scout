import OpenAI from 'openai';
import chalk from 'chalk';
import { v4 as uuidv4 } from 'uuid';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions.js';
import { ALL_TOOLS, executeTool } from './tools/index.js';
import { insertEvent, updateSessionStatus } from './db.js';
import {
  llmCircuitBreaker,
  withRetry,
  detectLoop,
  TOTAL_REQUEST_BUDGET_MS,
} from './resilience.js';
import type { Config } from './config.js';

const SESSION_TOKEN_BUDGET = 50_000;

export async function runAgent(
  prompt: string,
  sessionId: string,
  config: Config
): Promise<void> {
  const client = new OpenAI({ apiKey: config.anthropicApiKey }); // reuses same config field

  const messages: ChatCompletionMessageParam[] = [
    { role: 'user', content: prompt },
  ];

  let stepCount = 0;
  let totalTokensThisSession = 0;
  const recentToolCalls: string[] = [];

  const onSigint = () => {
    console.log(chalk.yellow('\nInterrupted. Cleaning up...'));
    updateSessionStatus(sessionId, 'error');
    process.exit(0);
  };
  process.once('SIGINT', onSigint);

  try {
    while (true) {
      stepCount++;

      if (stepCount > (config.maxSteps ?? 20)) {
        console.log(chalk.red(`\nMax steps (${config.maxSteps ?? 20}) reached. Stopping.`));
        updateSessionStatus(sessionId, 'error');
        break;
      }

      if (totalTokensThisSession > SESSION_TOKEN_BUDGET) {
        console.log(chalk.red('\nSession token budget exhausted. Stopping.'));
        updateSessionStatus(sessionId, 'error');
        break;
      }

      const response = await llmCircuitBreaker.execute(() =>
        withRetry(
          async () => {
            // enforce total request budget with AbortSignal
            const controller = new AbortController();
            const timeout = setTimeout(
              () => controller.abort(),
              TOTAL_REQUEST_BUDGET_MS
            );

            try {
              // OpenAI streaming
              const stream = await client.chat.completions.create(
              {
                model: 'gpt-4o',
                max_tokens: 8096,
                tools: ALL_TOOLS,
                tool_choice: 'auto',
                messages,
                stream: true,
                stream_options: { include_usage: true },  // ← add this line
              },
              { signal: controller.signal }
            );

              // collect streamed chunks
              let fullContent = '';
              const toolCallAccumulator: Record<number, {
                id: string;
                name: string;
                arguments: string;
              }> = {};

              let finishReason: string | null = null;
              let promptTokens = 0;
              let completionTokens = 0;

              for await (const chunk of stream) {
                const delta = chunk.choices[0]?.delta;
                finishReason = chunk.choices[0]?.finish_reason ?? finishReason;

                // stream text to stdout
                if (delta?.content) {
                  process.stdout.write(delta.content);
                  fullContent += delta.content;
                }

                // accumulate tool call deltas
                if (delta?.tool_calls) {
                  for (const tc of delta.tool_calls) {
                    const idx = tc.index;
                    if (!toolCallAccumulator[idx]) {
                      toolCallAccumulator[idx] = {
                        id: tc.id ?? '',
                        name: tc.function?.name ?? '',
                        arguments: '',
                      };
                    }
                    if (tc.id) toolCallAccumulator[idx].id = tc.id;
                    if (tc.function?.name) toolCallAccumulator[idx].name = tc.function.name;
                    if (tc.function?.arguments) {
                      toolCallAccumulator[idx].arguments += tc.function.arguments;
                    }
                  }
                }

                // usage is in the last chunk
                if (chunk.usage) {
                  promptTokens = chunk.usage.prompt_tokens ?? 0;
                  completionTokens = chunk.usage.completion_tokens ?? 0;
                }
              }

              clearTimeout(timeout);

              return {
                fullContent,
                toolCalls: Object.values(toolCallAccumulator),
                finishReason,
                usage: { input_tokens: promptTokens, output_tokens: completionTokens },
              };
            } catch (err) {
              clearTimeout(timeout);
              throw err;
            }
          },
          {
            maxAttempts: 4,
            delayMs: [1000, 2000, 4000, 8000],
            useJitter: true,
            label: 'LLM request',
          }
        )
      );

      totalTokensThisSession +=
        response.usage.input_tokens + response.usage.output_tokens;

      // persist assistant message
      insertEvent({
        id: uuidv4(),
        session_id: sessionId,
        type: 'assistant_message',
        payload: JSON.stringify({
          content: response.fullContent,
          tool_calls: response.toolCalls,
        }),
        tokens_in: response.usage.input_tokens,
        tokens_out: response.usage.output_tokens,
        created_at: Date.now(),
        synced: 0,
      });

      // end_turn equivalent in OpenAI is finish_reason === 'stop'
      if (response.finishReason === 'stop' || response.toolCalls.length === 0) {
        process.stdout.write('\n');
        updateSessionStatus(sessionId, 'complete');
        break;
      }

      if (response.finishReason === 'tool_calls') {
        // append assistant message with tool_calls to history
        messages.push({
          role: 'assistant',
          content: response.fullContent || null,
          tool_calls: response.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function' as const,
            function: {
              name: tc.name,
              arguments: tc.arguments,
            },
          })),
        });

        // execute each tool and append results
        for (const tc of response.toolCalls) {
          const callSig = `${tc.name}:${tc.arguments}`;
          recentToolCalls.push(callSig);

          if (detectLoop(recentToolCalls)) {
            console.log(chalk.red('\nLoop detected: agent is repeating itself. Stopping.'));
            updateSessionStatus(sessionId, 'error');
            process.removeListener('SIGINT', onSigint);
            return;
          }

          console.log(chalk.cyan(`\n[tool: ${tc.name}]`));

          let parsedInput: unknown = {};
          try {
            parsedInput = JSON.parse(tc.arguments);
          } catch {
            parsedInput = {};
          }

          insertEvent({
            id: uuidv4(),
            session_id: sessionId,
            type: 'tool_call',
            payload: JSON.stringify({ name: tc.name, input: parsedInput }),
            tokens_in: 0,
            tokens_out: 0,
            created_at: Date.now(),
            synced: 0,
          });

          const result = await executeTool(tc.name, parsedInput);
          const preview = result.length > 200 ? result.slice(0, 200) + '...' : result;
          console.log(chalk.gray(preview));

          insertEvent({
            id: uuidv4(),
            session_id: sessionId,
            type: 'tool_result',
            payload: JSON.stringify({ tool_call_id: tc.id, content: result }),
            tokens_in: 0,
            tokens_out: 0,
            created_at: Date.now(),
            synced: 0,
          });

          // OpenAI tool results go as role: 'tool' messages
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: result,
          });
        }
      }
    }
  } finally {
    process.removeListener('SIGINT', onSigint);
  }
}