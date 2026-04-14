import { afterEach, describe, expect, it } from "vitest";

import type { AIProvider, ProviderStreamEvent, StreamInput } from "./providers/AIProvider.js";
import { resetCircuits } from "./circuitBreaker.js";
import { runProviderStreamWithRetry } from "./streamRuntime.js";

class SequenceProvider implements AIProvider {
  private readonly factories: Array<() => AsyncGenerator<ProviderStreamEvent, void, undefined>>;
  private cursor = 0;

  constructor(factories: Array<() => AsyncGenerator<ProviderStreamEvent, void, undefined>>) {
    this.factories = factories;
  }

  streamResponse(_input: StreamInput): AsyncGenerator<ProviderStreamEvent, void, undefined> {
    const index = Math.min(this.cursor, this.factories.length - 1);
    this.cursor += 1;
    return this.factories[index]();
  }
}

function runtimeConfig() {
  return {
    timeoutMs: 50,
    maxAttempts: 3,
    baseDelayMs: 1,
    circuitBreaker: {
      key: "test-provider",
      failureThreshold: 2,
      cooldownMs: 100,
    },
  };
}

afterEach(() => {
  resetCircuits();
});

describe("runProviderStreamWithRetry", () => {
  it("retries transient failures before first delta", async () => {
    const provider = new SequenceProvider([
      async function* () {
        throw new Error("429 rate limit");
      },
      async function* () {
        yield { type: "delta", text: "hello" } as const;
        yield {
          type: "usage",
          usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
        } as const;
        yield { type: "done", finishReason: "stop" } as const;
      },
    ]);

    const deltas: string[] = [];
    const result = await runProviderStreamWithRetry({
      provider,
      input: { model: "gpt-4o-mini", messages: [], prompt: "hi" },
      config: runtimeConfig(),
      shouldStop: () => false,
      onDelta: (text) => deltas.push(text),
    });

    expect(result.attempts).toBe(2);
    expect(result.output).toBe("hello");
    expect(deltas).toEqual(["hello"]);
  });

  it("does not retry once delta has already been emitted", async () => {
    const provider = new SequenceProvider([
      async function* () {
        yield { type: "delta", text: "partial" } as const;
        throw new Error("503 provider error");
      },
      async function* () {
        yield { type: "delta", text: "should-not-run" } as const;
      },
    ]);

    await expect(
      runProviderStreamWithRetry({
        provider,
        input: { model: "gpt-4o-mini", messages: [], prompt: "hi" },
        config: runtimeConfig(),
        shouldStop: () => false,
        onDelta: () => undefined,
      })
    ).rejects.toThrow(/503/i);
  });

  it("opens circuit breaker after repeated failures", async () => {
    const provider = new SequenceProvider([
      async function* () {
        throw new Error("500 upstream");
      },
    ]);

    const config = runtimeConfig();

    await expect(
      runProviderStreamWithRetry({
        provider,
        input: { model: "gpt-4o-mini", messages: [], prompt: "a" },
        config,
        shouldStop: () => false,
        onDelta: () => undefined,
      })
    ).rejects.toThrow();

    await expect(
      runProviderStreamWithRetry({
        provider,
        input: { model: "gpt-4o-mini", messages: [], prompt: "b" },
        config,
        shouldStop: () => false,
        onDelta: () => undefined,
      })
    ).rejects.toThrow(/circuit breaker is open/i);
  });

  it("fails with timeout when provider stalls", async () => {
    const provider = new SequenceProvider([
      async function* () {
        await new Promise((resolve) => setTimeout(resolve, 120));
        yield { type: "delta", text: "late" } as const;
      },
    ]);

    await expect(
      runProviderStreamWithRetry({
        provider,
        input: { model: "gpt-4o-mini", messages: [], prompt: "hi" },
        config: {
          ...runtimeConfig(),
          timeoutMs: 20,
          maxAttempts: 1,
        },
        shouldStop: () => false,
        onDelta: () => undefined,
      })
    ).rejects.toThrow(/timeout/i);
  });
});
