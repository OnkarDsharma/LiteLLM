import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { signAccessToken } from "./utils/jwt.js";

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
const createCheckoutSessionMock = vi.fn();
const claimFreePassForUserMock = vi.fn();

vi.mock("./config/prisma.js", () => ({
  prisma: {
    pass: {
      update: prismaUpdateMock,
    },
  },
}));

vi.mock("./services/chatSessionService.js", () => ({
  appendMessages: appendMessagesMock,
  getOrCreateSession: getOrCreateSessionMock,
}));

vi.mock("./services/passValidationService.js", () => ({
  validatePassAccess: validatePassAccessMock,
}));

vi.mock("./services/ai/providerRegistry.js", () => ({
  resolveProvider: resolveProviderMock,
}));

vi.mock("./services/ai/streamRuntime.js", () => ({
  runProviderStreamWithRetry: runProviderStreamWithRetryMock,
}));

vi.mock("./services/tokenUsageService.js", () => ({
  computeUsage: computeUsageMock,
  incrementUsedTokens: incrementUsedTokensMock,
}));

vi.mock("./services/promptCacheService.js", () => ({
  buildPromptCacheKey: buildPromptCacheKeyMock,
  getPromptCache: getPromptCacheMock,
  setPromptCache: setPromptCacheMock,
}));

vi.mock("./services/billingService.js", () => ({
  createCheckoutSession: createCheckoutSessionMock,
  activatePassForUser: vi.fn(),
  markStripeEventProcessed: vi.fn().mockResolvedValue(true),
}));

vi.mock("./services/freePassService.js", () => ({
  claimFreePassForUser: claimFreePassForUserMock,
}));

function authHeader(userId = "user-1"): string {
  const token = signAccessToken({ sub: userId, email: "user@example.com" });
  return `Bearer ${token}`;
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
    onDelta("hello from provider");
    return {
      output: "hello from provider",
      usage: {
        promptTokens: 4,
        completionTokens: 6,
        totalTokens: 10,
      },
      finishReason: "stop",
      attempts: 1,
    };
  });
  computeUsageMock.mockReturnValue({
    promptTokens: 4,
    completionTokens: 6,
    totalTokens: 10,
  });
  incrementUsedTokensMock.mockResolvedValue(10);
  buildPromptCacheKeyMock.mockReturnValue("cache:key");
  getPromptCacheMock.mockResolvedValue({ key: "cache:key", value: null });
  setPromptCacheMock.mockResolvedValue(undefined);
  prismaUpdateMock.mockResolvedValue({});
  createCheckoutSessionMock.mockResolvedValue("https://checkout.stripe.test/session_123");
  claimFreePassForUserMock.mockResolvedValue({
    activePass: {
      id: "11111111-1111-1111-1111-111111111111",
      status: "ACTIVE",
      startTime: "2030-01-01T00:00:00.000Z",
      endTime: "2030-01-01T02:00:00.000Z",
      tokenLimit: 100000,
      tokensUsed: 0,
      tokensRemaining: 100000,
      secondsRemaining: 7200,
    },
    issued: true,
  });
});

describe("POST /api/chat integration", () => {
  it("rejects unauthenticated requests", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await request(app).post("/api/chat").send({
      passId: "11111111-1111-1111-1111-111111111111",
      message: "hello",
      model: "gpt-4o-mini",
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("streams SSE events for authenticated requests", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await request(app)
      .post("/api/chat")
      .set("Authorization", authHeader())
      .send({
        passId: "11111111-1111-1111-1111-111111111111",
        message: "hello",
        model: "gpt-4o-mini",
      });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.text).toContain("event: meta");
    expect(response.text).toContain("event: delta");
    expect(response.text).toContain("event: done");
    expect(incrementUsedTokensMock).toHaveBeenCalledTimes(1);
    expect(prismaUpdateMock).toHaveBeenCalledTimes(1);
  });

  it("does not charge tokens when generation fails", async () => {
    runProviderStreamWithRetryMock.mockRejectedValueOnce(new Error("timeout while streaming"));

    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await request(app)
      .post("/api/chat")
      .set("Authorization", authHeader())
      .send({
        passId: "11111111-1111-1111-1111-111111111111",
        message: "hello",
        model: "gpt-4o-mini",
      });

    expect(response.status).toBe(200);
    expect(response.text).toContain("event: error");
    expect(incrementUsedTokensMock).not.toHaveBeenCalled();
    expect(prismaUpdateMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/billing/checkout-session integration", () => {
  it("rejects unauthenticated checkout requests", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await request(app).post("/api/billing/checkout-session");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("returns checkout url for authenticated users", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await request(app)
      .post("/api/billing/checkout-session")
      .set("Authorization", authHeader());

    expect(response.status).toBe(200);
    expect(response.body.checkoutUrl).toBe("https://checkout.stripe.test/session_123");
    expect(createCheckoutSessionMock).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/passes/free-token integration", () => {
  it("rejects unauthenticated requests", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await request(app).post("/api/passes/free-token").send({
      freeToken: "demo",
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("claims free pass for authenticated user", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await request(app)
      .post("/api/passes/free-token")
      .set("Authorization", authHeader())
      .send({ freeToken: "demo" });

    expect(response.status).toBe(200);
    expect(response.body.issued).toBe(true);
    expect(response.body.activePass.status).toBe("ACTIVE");
    expect(claimFreePassForUserMock).toHaveBeenCalledWith("user-1", "demo");
  });
});

describe("POST /api/dev/login integration", () => {
  it("issues a valid token for local development", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await request(app).post("/api/dev/login").send({
      userId: "dev-user",
    });

    expect(response.status).toBe(200);
    expect(typeof response.body.token).toBe("string");
    expect(response.body.token.length).toBeGreaterThan(20);
  });
});
