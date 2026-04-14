import { PassStatus } from "@prisma/client";

import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { redis } from "../config/redis.js";

export type CheckoutSessionRequest = {
  userId: string;
  userEmail?: string;
};

export async function createCheckoutSession(input: CheckoutSessionRequest): Promise<string> {
  const stripe = (await import("../config/stripe.js")).getStripeClient();

  if (!env.STRIPE_PRICE_ID) {
    throw new Error("STRIPE_PRICE_ID is not configured");
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price: env.STRIPE_PRICE_ID,
        quantity: 1,
      },
    ],
    success_url: env.STRIPE_SUCCESS_URL,
    cancel_url: env.STRIPE_CANCEL_URL,
    metadata: {
      userId: input.userId,
    },
    customer_email: input.userEmail,
  });

  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL");
  }

  return session.url;
}

export async function activatePassForUser(userId: string): Promise<void> {
  const now = new Date();
  const end = new Date(now.getTime() + env.PASS_DURATION_HOURS * 60 * 60 * 1000);

  await prisma.pass.create({
    data: {
      userId,
      startTime: now,
      endTime: end,
      tokenLimit: env.PASS_DEFAULT_TOKEN_LIMIT,
      status: PassStatus.ACTIVE,
    },
  });
}

export async function markStripeEventProcessed(eventId: string): Promise<boolean> {
  if (!redis.isOpen) {
    return true;
  }

  const key = `stripe_event_processed:${eventId}`;
  const result = await redis.set(key, "1", {
    NX: true,
    EX: env.STRIPE_EVENT_IDEMPOTENCY_TTL_SECONDS,
  });

  return result === "OK";
}
