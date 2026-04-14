import { beforeEach, describe, expect, it, vi } from "vitest";

const getStripeClientMock = vi.fn();
const markStripeEventProcessedMock = vi.fn();
const activatePassForUserMock = vi.fn();
const logInfoMock = vi.fn();
const logErrorMock = vi.fn();

vi.mock("../config/env.js", () => ({
  env: {
    STRIPE_WEBHOOK_SECRET: "whsec_test_123",
  },
}));

vi.mock("../config/stripe.js", () => ({
  getStripeClient: getStripeClientMock,
}));

vi.mock("../services/billingService.js", () => ({
  markStripeEventProcessed: markStripeEventProcessedMock,
  activatePassForUser: activatePassForUserMock,
}));

vi.mock("../utils/logger.js", () => ({
  logInfo: logInfoMock,
  logError: logErrorMock,
}));

type FakeResponse = {
  statusCode: number;
  body: unknown;
  text: string;
  status: (code: number) => FakeResponse;
  json: (payload: unknown) => void;
  send: (payload: string) => void;
};

function createFakeResponse(): FakeResponse {
  return {
    statusCode: 200,
    body: undefined,
    text: "",
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
    },
    send(payload: string) {
      this.text = payload;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();

  markStripeEventProcessedMock.mockResolvedValue(true);
  activatePassForUserMock.mockResolvedValue(undefined);

  getStripeClientMock.mockReturnValue({
    webhooks: {
      constructEvent: vi.fn().mockReturnValue({
        id: "evt_123",
        type: "checkout.session.completed",
        data: {
          object: {
            metadata: {
              userId: "user-1",
            },
          },
        },
      }),
    },
  });
});

describe("postStripeWebhook", () => {
  it("rejects missing signature", async () => {
    const { postStripeWebhook } = await import("./stripeWebhookController.js");

    const req = { headers: {}, body: Buffer.from("{}") };
    const res = createFakeResponse();

    await postStripeWebhook(req as never, res as never);

    expect(res.statusCode).toBe(400);
    expect(res.text).toContain("Missing stripe-signature header");
  });

  it("dedupes already processed webhook events", async () => {
    const { postStripeWebhook } = await import("./stripeWebhookController.js");

    markStripeEventProcessedMock.mockResolvedValueOnce(false);

    const req = {
      headers: { "stripe-signature": "sig_123" },
      body: Buffer.from("{}"),
    };
    const res = createFakeResponse();

    await postStripeWebhook(req as never, res as never);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true, deduped: true });
    expect(activatePassForUserMock).not.toHaveBeenCalled();
  });

  it("activates pass when checkout session is completed", async () => {
    const { postStripeWebhook } = await import("./stripeWebhookController.js");

    const req = {
      headers: { "stripe-signature": "sig_123" },
      body: Buffer.from("{}"),
    };
    const res = createFakeResponse();

    await postStripeWebhook(req as never, res as never);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true });
    expect(activatePassForUserMock).toHaveBeenCalledWith("user-1");
    expect(logInfoMock).toHaveBeenCalledWith(
      "stripe_webhook_processed",
      expect.objectContaining({ eventId: "evt_123" })
    );
  });
});
