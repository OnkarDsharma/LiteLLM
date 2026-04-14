import type { Request, Response } from "express";
import Stripe from "stripe";

import { env } from "../config/env.js";
import { getStripeClient } from "../config/stripe.js";
import { activatePassForUser, markStripeEventProcessed } from "../services/billingService.js";
import { logError, logInfo } from "../utils/logger.js";

export async function postStripeWebhook(req: Request, res: Response): Promise<void> {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    res.status(503).json({
      error: {
        code: "WEBHOOK_NOT_CONFIGURED",
        message: "Stripe webhook secret is missing",
      },
    });
    return;
  }

  const signature = req.headers["stripe-signature"];
  if (!signature || Array.isArray(signature)) {
    res.status(400).send("Missing stripe-signature header");
    return;
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(req.body, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (error) {
    res.status(400).send(`Webhook signature verification failed: ${error instanceof Error ? error.message : "unknown"}`);
    return;
  }

  const shouldProcess = await markStripeEventProcessed(event.id);
  if (!shouldProcess) {
    res.status(200).json({ received: true, deduped: true });
    return;
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.userId;
      if (userId) {
        await activatePassForUser(userId);
      }
    }

    logInfo("stripe_webhook_processed", {
      eventId: event.id,
      type: event.type,
    });

    res.status(200).json({ received: true });
  } catch (error) {
    logError("stripe_webhook_failed", {
      eventId: event.id,
      type: event.type,
      message: error instanceof Error ? error.message : "unknown",
    });
    res.status(500).json({
      error: {
        code: "WEBHOOK_PROCESSING_FAILED",
        message: "Failed to process Stripe webhook",
      },
    });
  }
}
