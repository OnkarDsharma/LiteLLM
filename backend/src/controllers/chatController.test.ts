import { beforeEach, describe, expect, it, vi } from "vitest";

const appendMessagesMock = vi.fn();
const getOrCreateSessionMock = vi.fn();
const validatePassAccessMock = vi.fn();
const resolveProviderMock = vi.fn();
const runProviderStreamWithRetryMock = vi.fn();
const computeUsageMock = vi.fn();
const incrementUsedTokensMock = vi.fn();
const buildPromptCacheKeyMock = vi.fn();
const getPromptCacheMock = vi.fn();
const setPromptCacheMock = vi.fn();
const prismaUpdateMock = vi.fn();
const logInfoMock = vi.fn();
const logWarnMock = vi.fn();
const logErrorMock = vi.fn();

vi.mock("../config/env.js", () => ({
  env: {
    AI_DEFAULT_MODEL: "gpt-4o-mini",
    AI_STREAM_TIMEOUT_MS: 1000,
    AI_RETRY_MAX_ATTEMPTS: 3,
    AI_RETRY_BASE_DELAY_MS: 10,
    AI_CIRCUIT_BREAKER_FAILURE_THRESHOLD: 5,
    AI_CIRCUIT_BREAKER_COOLDOWN_MS: 30000,
  },
}));

vi.mock("../config/prisma.js", () => ({
  prisma: {
    pass: {
      update: prismaUpdateMock,
    },
  },
}));

vi.mock("../services/chatSessionService.js", () => ({
  appendMessages: appendMessagesMock,
  getOrCreateSession: getOrCreateSessionMock,
}));

vi.mock("../services/passValidationService.js", () => ({
  validatePassAccess: validatePassAccessMock,
}));

vi.mock("../services/ai/providerRegistry.js", () => ({
  resolveProvider: resolveProviderMock,
}));

vi.mock("../services/ai/streamRuntime.js", () => ({
  runProviderStreamWithRetry: runProviderStreamWithRetryMock,
}));

vi.mock("../services/tokenUsageService.js", () => ({
  computeUsage: computeUsageMock,
  incrementUsedTokens: incrementUsedTokensMock,
}));

vi.mock("../services/promptCacheService.js", () => ({
  buildPromptCacheKey: buildPromptCacheKeyMock,
  getPromptCache: getPromptCacheMock,
  setPromptCache: setPromptCacheMock,
}));

vi.mock("../utils/logger.js", () => ({
  logInfo: logInfoMock,
  logWarn: logWarnMock,
  logError: logErrorMock,
}));

type FakeResponse = {
  statusCode: number;
  headers: Record<string, string>;
  writes: string[];
  ended: boolean;
  status: (code: number) => FakeResponse;
  setHeader: (name: string, value: string) => void;
  flushHeaders: () => void;
  write: (chunk: string) => void;
  end: () => void;
};

function createFakeResponse(): FakeResponse {
  return {
    statusCode: 0,
    headers: {},
    writes: [],
    ended: false,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
    flushHeaders() {
      return;
    },
    write(chunk: string) {
      this.writes.push(chunk);
    },
    end() {
      this.ended = true;
    },
  };
}

function createFakeRequest() {
  const handlers: Record<string, Array<() => void>> = {};

  return {
    body: {
      passId: "11111111-1111-1111-1111-111111111111",
      message: "Hello world",
      model: "gpt-4o-mini",
    },
    user: {
      userId: "user-1",
    },
    on(event: string, callback: () => void) {
      handlers[event] ??= [];
      handlers[event].push(callback);
    },
    trigger(event: string) {
      for (const callback of handlers[event] ?? []) {
        callback();
      }
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();

  appendMessagesMock.mockResolvedValue(undefined);
  getOrCreateSessionMock.mockResolvedValue([]);
  validatePassAccessMock.mockResolvedValue({
    ok: true,
    pass: {
      id: "11111111-1111-1111-1111-111111111111",
      userId: "user-1",
      endTime: new Date("2030-01-01T00:00:00.000Z"),
      tokenLimit: 100000,
      tokensUsed: 0,
    },
  });
  resolveProviderMock.mockReturnValue({
    provider: { id: "provider" },
    source: "openai",
  });
  runProviderStreamWithRetryMock.mockImplementation(async ({ onDelta }: { onDelta: (text: string) => void }) => {
    onDelta("assistant output");
    return {
      output: "assistant output",
      usage: {
        promptTokens: 10,
        completionTokens: 15,
        totalTokens: 25,
      },
      finishReason: "stop",
      attempts: 1,
    };
  });
  computeUsageMock.mockReturnValue({
    promptTokens: 10,
    completionTokens: 15,
    totalTokens: 25,
  });
  incrementUsedTokensMock.mockResolvedValue(25);
  buildPromptCacheKeyMock.mockReturnValue("cache:key");
  getPromptCacheMock.mockResolvedValue({ key: "cache:key", value: null });
  setPromptCacheMock.mockResolvedValue(undefined);
  prismaUpdateMock.mockResolvedValue({});
});

describe("postChat", () => {
  it("streams success and persists token usage once", async () => {
    const { postChat } = await import("./chatController.js");

    const req = createFakeRequest();
    const res = createFakeResponse();

    await postChat(req as never, res as never);

    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toBe("text/event-stream");
    expect(res.ended).toBe(true);

    const sse = res.writes.join("");
    expect(sse).toContain("event: meta");
    expect(sse).toContain("event: delta");
    expect(sse).toContain("event: done");

    expect(appendMessagesMock).toHaveBeenCalledTimes(2);
    expect(incrementUsedTokensMock).toHaveBeenCalledTimes(1);
    expect(prismaUpdateMock).toHaveBeenCalledTimes(1);
    expect(setPromptCacheMock).toHaveBeenCalledTimes(1);
    expect(logInfoMock).toHaveBeenCalledWith(
      "chat_completed",
      expect.objectContaining({ totalTokens: 25 })
    );
  });

  it("emits error event and avoids charging on generation failure", async () => {
    const { postChat } = await import("./chatController.js");

    runProviderStreamWithRetryMock.mockRejectedValueOnce(new Error("503 provider unavailable"));

    const req = createFakeRequest();
    const res = createFakeResponse();

    await postChat(req as never, res as never);

    const sse = res.writes.join("");
    expect(sse).toContain("event: error");

    expect(appendMessagesMock).toHaveBeenCalledTimes(1);
    expect(incrementUsedTokensMock).not.toHaveBeenCalled();
    expect(prismaUpdateMock).not.toHaveBeenCalled();
    expect(setPromptCacheMock).not.toHaveBeenCalled();
    expect(logErrorMock).toHaveBeenCalledWith(
      "chat_failed",
      expect.objectContaining({ message: "503 provider unavailable" })
    );
  });

  it("uses cached response path without provider runtime call", async () => {
    const { postChat } = await import("./chatController.js");

    getPromptCacheMock.mockResolvedValueOnce({
      key: "cache:key",
      value: {
        response: "cached response",
        usage: {
          promptTokens: 9,
          completionTokens: 11,
          totalTokens: 20,
        },
      },
    });

    const req = createFakeRequest();
    const res = createFakeResponse();

    await postChat(req as never, res as never);

    const sse = res.writes.join("");
    expect(sse).toContain("cacheHit");
    expect(runProviderStreamWithRetryMock).not.toHaveBeenCalled();
    expect(incrementUsedTokensMock).toHaveBeenCalledTimes(1);
    expect(prismaUpdateMock).toHaveBeenCalledTimes(1);
  });
});
