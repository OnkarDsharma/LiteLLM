import type { ProviderStreamEvent, StreamInput, TokenUsage } from "./providers/AIProvider.js";
import type { AIProvider } from "./providers/AIProvider.js";
import { isCircuitOpen, registerFailure, registerSuccess } from "./circuitBreaker.js";

export type StreamRuntimeConfig = {
  timeoutMs: number;
  maxAttempts: number;
  baseDelayMs: number;
  circuitBreaker: {
    key: string;
    failureThreshold: number;
    cooldownMs: number;
  };
};

export type StreamRuntimeResult = {
  output: string;
  usage?: TokenUsage;
  finishReason?: string;
  attempts: number;
};

type StreamRuntimeInput = {
  provider: AIProvider;
  input: StreamInput;
  config: StreamRuntimeConfig;
  shouldStop: () => boolean;
  onDelta: (text: string) => void;
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shouldRetry(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message.toLowerCase();
  return (
    message.includes("429") ||
    message.includes("rate") ||
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("503") ||
    message.includes("502") ||
    message.includes("500")
  );
}

async function nextWithTimeout(
  iterator: AsyncGenerator<ProviderStreamEvent, void, undefined>,
  timeoutMs: number
): Promise<IteratorResult<ProviderStreamEvent, void>> {
  return await Promise.race([
    iterator.next(),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`Provider stream timeout after ${timeoutMs}ms`)), timeoutMs);
    }),
  ]);
}

export async function runProviderStreamWithRetry({
  provider,
  input,
  config,
  shouldStop,
  onDelta,
}: StreamRuntimeInput): Promise<StreamRuntimeResult> {
  if (isCircuitOpen(config.circuitBreaker.key, config.circuitBreaker.cooldownMs)) {
    throw new Error("Circuit breaker is open for selected provider");
  }

  let attempt = 0;

  while (attempt < config.maxAttempts) {
    attempt += 1;
    let output = "";
    let usage: TokenUsage | undefined;
    let finishReason: string | undefined;
    let emittedDelta = false;

    try {
      const iterator = provider.streamResponse(input);

      while (!shouldStop()) {
        const next = await nextWithTimeout(iterator, config.timeoutMs);

        if (next.done) {
          break;
        }

        const event = next.value;
        if (event.type === "delta") {
          emittedDelta = true;
          output += event.text;
          onDelta(event.text);
        }

        if (event.type === "usage") {
          usage = event.usage;
        }

        if (event.type === "done") {
          finishReason = event.finishReason;
        }
      }

      registerSuccess(config.circuitBreaker.key);

      return {
        output,
        usage,
        finishReason,
        attempts: attempt,
      };
    } catch (error) {
      registerFailure(config.circuitBreaker.key, config.circuitBreaker.failureThreshold);

      const canRetry = !emittedDelta && shouldRetry(error) && attempt < config.maxAttempts;
      if (!canRetry) {
        throw error;
      }

      const delayMs = config.baseDelayMs * 2 ** (attempt - 1);
      await wait(delayMs);
    }
  }

  throw new Error("Provider stream retries exhausted");
}
