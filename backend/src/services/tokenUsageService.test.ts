import { describe, expect, it } from "vitest";

import { computeUsage } from "./tokenUsageService.js";

describe("computeUsage", () => {
  it("uses provider usage when available", () => {
    const usage = computeUsage("gpt-4o-mini", "hello", "world", {
      promptTokens: 5,
      completionTokens: 7,
      totalTokens: 12,
    });

    expect(usage).toEqual({
      promptTokens: 5,
      completionTokens: 7,
      totalTokens: 12,
    });
  });

  it("falls back to tokenizer counting when provider usage is missing", () => {
    const usage = computeUsage("gpt-4o-mini", "hello there", "general kenobi");

    expect(usage.promptTokens).toBeGreaterThan(0);
    expect(usage.completionTokens).toBeGreaterThan(0);
    expect(usage.totalTokens).toBe(usage.promptTokens + usage.completionTokens);
  });

  it("does not force minimum tokens for empty completion", () => {
    const usage = computeUsage("gpt-4o-mini", "hello", "");

    expect(usage.promptTokens).toBeGreaterThan(0);
    expect(usage.completionTokens).toBe(0);
  });
});
