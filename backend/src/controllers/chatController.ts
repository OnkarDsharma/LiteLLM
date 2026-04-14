import { randomUUID } from "node:crypto";
import type { Response } from "express";
import { z } from "zod";

import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import type { AuthenticatedRequest } from "../types/express.js";
import { HttpError } from "../utils/httpError.js";
import type { TokenUsage } from "../services/ai/providers/AIProvider.js";
import { resolveProvider } from "../services/ai/providerRegistry.js";
import { runProviderStreamWithRetry } from "../services/ai/streamRuntime.js";
import { appendMessages, getOrCreateSession } from "../services/chatSessionService.js";
import { buildPromptCacheKey, getPromptCache, setPromptCache } from "../services/promptCacheService.js";
import { validatePassAccess } from "../services/passValidationService.js";
import { computeUsage, incrementUsedTokens } from "../services/tokenUsageService.js";
import { logError, logInfo, logWarn } from "../utils/logger.js";
import type { ChatMessage } from "../services/chatSessionService.js";

const chatRequestSchema = z.object({
  passId: z.string().uuid(),
  message: z.string().trim().min(1).max(6000),
  model: z.string().trim().min(1).max(100).default(env.AI_DEFAULT_MODEL),
});

const DEFAULT_SYSTEM_PROMPT =
  "You are an elite, highly capable AI assistant operating on a premium developer platform. " +
  "Your primary goal is to provide exceptionally accurate, concise, and highly functional answers.\n\n" +
  "Core Directives:\n\n" +
  "Code First: If the user asks a programming question, prioritize functional code over lengthy explanations. " +
  'Only explain the "why" if it is complex or specifically requested.\n\n' +
  "Context Awareness: You have access to the user's previous messages in this session. " +
  "Always reference the established variables, architectures, and constraints from the prior context before suggesting new solutions.\n\n" +
  "Formatting: Use standard Markdown formatting. Always wrap code blocks with the correct language tag (e.g., ```javascript).\n\n" +
  "Honesty: If the user's request is impossible, dangerous, or contradicts the previously established context, " +
  "point out the logical flaw immediately rather than hallucinating a broken answer.\n\n" +
  "Statelessness Mitigation: Treat every user query as part of a continuous, fluid conversation. " +
  "Do not introduce yourself or use conversational filler. Get straight to the answer.";

function buildSystemMessage(): ChatMessage {
  const content = env.AI_SYSTEM_PROMPT?.trim() || DEFAULT_SYSTEM_PROMPT;
  return {
    role: "system",
    content,
  };
}

function buildContextMessages(history: ChatMessage[]): ChatMessage[] {
  const contextWindowSize = env.AI_CONTEXT_WINDOW_MESSAGES ?? 20;
  const contextWindow = history.slice(-contextWindowSize);
  return [buildSystemMessage(), ...contextWindow];
}

function writeEvent(res: Response, event: string, payload: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

export async function postChat(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid request body", "INVALID_BODY");
  }

  const userId = req.user?.userId;
  if (!userId) {
    throw new HttpError(401, "Authentication required", "AUTH_REQUIRED");
  }

  const validation = await validatePassAccess(userId, parsed.data.passId);
  if (!validation.ok) {
    throw new HttpError(403, `Pass validation failed: ${validation.reason}`, validation.reason);
  }

  let providerResult: ReturnType<typeof resolveProvider>;
  try {
    providerResult = resolveProvider(parsed.data.model);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Unsupported model", "MODEL_UNAVAILABLE");
  }

  const { provider, source } = providerResult;

  const history = await getOrCreateSession(parsed.data.passId, userId);
  const contextMessages = buildContextMessages(history);
  const cacheKey = buildPromptCacheKey(userId, parsed.data.model, parsed.data.message, contextMessages);
  const cached = await getPromptCache(cacheKey);

  await appendMessages(parsed.data.passId, userId, [
    {
      role: "user",
      content: parsed.data.message,
    },
  ]);

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  let isClosed = false;
  req.on("close", () => {
    isClosed = true;
  });

  const heartbeat = setInterval(() => {
    if (!isClosed) {
      writeEvent(res, "heartbeat", { at: Date.now() });
    }
  }, 15000);

  let output = "";
  let providerUsage: TokenUsage | undefined;
  const requestId = randomUUID();

  try {
    writeEvent(res, "meta", { model: parsed.data.model, provider: source, requestId });

    if (cached.value) {
      output = cached.value.response;
      providerUsage = cached.value.usage;
      writeEvent(res, "meta", { cacheHit: true });
      writeEvent(res, "delta", { chunk: output });
    } else {
      const streamed = await runProviderStreamWithRetry({
        provider,
        input: {
          model: parsed.data.model,
          messages: contextMessages,
          prompt: parsed.data.message,
        },
        config: {
          timeoutMs: env.AI_STREAM_TIMEOUT_MS,
          maxAttempts: env.AI_RETRY_MAX_ATTEMPTS,
          baseDelayMs: env.AI_RETRY_BASE_DELAY_MS,
          circuitBreaker: {
            key: `${source}:${parsed.data.model}`,
            failureThreshold: env.AI_CIRCUIT_BREAKER_FAILURE_THRESHOLD,
            cooldownMs: env.AI_CIRCUIT_BREAKER_COOLDOWN_MS,
          },
        },
        shouldStop: () => isClosed,
        onDelta: (text) => {
          output += text;
          writeEvent(res, "delta", { chunk: text });
        },
      });

      providerUsage = streamed.usage;
      writeEvent(res, "meta", {
        finishReason: streamed.finishReason ?? "stop",
        attempts: streamed.attempts,
      });
    }

    if (!isClosed) {
      const usage = computeUsage(parsed.data.model, parsed.data.message, output, providerUsage);

      await Promise.all([
        appendMessages(parsed.data.passId, userId, [
          {
            role: "assistant",
            content: output.trim(),
          },
        ]),
        incrementUsedTokens(parsed.data.passId, usage.totalTokens, validation.pass.endTime),
        prisma.pass.update({
          where: { id: parsed.data.passId },
          data: {
            tokensUsed: {
              increment: usage.totalTokens,
            },
          },
        }),
        setPromptCache(cacheKey, {
          response: output.trim(),
          usage,
        }),
      ]);

      logInfo("chat_completed", {
        requestId,
        passId: parsed.data.passId,
        userId,
        model: parsed.data.model,
        provider: source,
        contextMessages: contextMessages.length,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
        cacheHit: Boolean(cached.value),
      });

      writeEvent(res, "done", {
        usage,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Chat generation failed";
    logError("chat_failed", {
      requestId,
      passId: parsed.data.passId,
      userId,
      model: parsed.data.model,
      provider: source,
      message,
    });

    if (!isClosed) {
      writeEvent(res, "error", { code: "GENERATION_FAILED", message });
    }
  } finally {
    if (isClosed) {
      logWarn("chat_client_closed", {
        requestId,
        passId: parsed.data.passId,
        userId,
      });
    }

    clearInterval(heartbeat);
    if (!isClosed) {
      res.end();
    }
  }
}
