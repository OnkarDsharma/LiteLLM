import { createHash } from "node:crypto";

import { env } from "../config/env.js";
import { redis } from "../config/redis.js";
import type { ChatMessage } from "./chatSessionService.js";
import type { TokenUsage } from "./ai/providers/AIProvider.js";

const KEY_PREFIX = "prompt_cache_v1";

type CacheValue = {
  response: string;
  usage: TokenUsage;
};

export type PromptCacheLookup = {
  key: string;
  value: CacheValue | null;
};

function keyFor(hash: string): string {
  return `${KEY_PREFIX}:${hash}`;
}

function hashInput(data: string): string {
  return createHash("sha256").update(data).digest("hex");
}

function stableHistory(history: ChatMessage[]): ChatMessage[] {
  const maxMessages = (env.AI_CONTEXT_WINDOW_MESSAGES ?? 20) + 1;

  return history.slice(-maxMessages).map((message) => ({
    role: message.role,
    content: message.content,
  }));
}

export function buildPromptCacheKey(
  userId: string,
  model: string,
  prompt: string,
  history: ChatMessage[]
): string {
  const payload = JSON.stringify({
    userId,
    model,
    prompt,
    history: stableHistory(history),
  });

  return keyFor(hashInput(payload));
}

export async function getPromptCache(key: string): Promise<PromptCacheLookup> {
  if (!env.AI_ENABLE_PROMPT_CACHE || !redis.isOpen) {
    return { key, value: null };
  }

  const raw = await redis.get(key);
  if (!raw) {
    return { key, value: null };
  }

  try {
    const parsed = JSON.parse(raw) as CacheValue;
    if (!parsed.response || !parsed.usage) {
      return { key, value: null };
    }

    return { key, value: parsed };
  } catch {
    return { key, value: null };
  }
}

export async function setPromptCache(key: string, value: CacheValue): Promise<void> {
  if (!env.AI_ENABLE_PROMPT_CACHE || !redis.isOpen) {
    return;
  }

  await redis.set(key, JSON.stringify(value), {
    EX: env.AI_PROMPT_CACHE_TTL_SECONDS,
  });
}
