import { redis } from "../config/redis.js";
import type { TokenUsage } from "./ai/providers/AIProvider.js";
import { countTokens } from "./tokenizerService.js";

const KEY_PREFIX = "pass_tokens_used";

function keyFor(passId: string): string {
  return `${KEY_PREFIX}:${passId}`;
}

export async function getUsedTokens(passId: string, fallback: number): Promise<number> {
  if (!redis.isOpen) {
    return fallback;
  }

  const value = await redis.get(keyFor(passId));
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function incrementUsedTokens(
  passId: string,
  amount: number,
  expiresAt: Date
): Promise<number | null> {
  if (!redis.isOpen) {
    return null;
  }

  const key = keyFor(passId);
  const nextValue = await redis.incrBy(key, amount);
  await redis.expireAt(key, Math.floor(expiresAt.getTime() / 1000));

  return nextValue;
}

export function countTokensForModel(text: string, model: string): number {
  return countTokens(text, model);
}

export function computeUsage(
  model: string,
  prompt: string,
  completion: string,
  providerUsage?: TokenUsage
): TokenUsage {
  if (providerUsage && providerUsage.totalTokens > 0) {
    return providerUsage;
  }

  const promptTokens = countTokensForModel(prompt, model);
  const completionTokens = countTokensForModel(completion, model);

  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}
