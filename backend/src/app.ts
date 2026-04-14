import cors from "cors";
import express from "express";

import { postStripeWebhook } from "./controllers/stripeWebhookController.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { billingRouter } from "./routes/billing.js";
import { chatRouter } from "./routes/chat.js";
import { devRouter } from "./routes/dev.js";
import { passRouter } from "./routes/passes.js";

export function createApp(): express.Express {
  const app = express();

  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );

  app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), async (req, res) => {
    await postStripeWebhook(req, res);
  });

  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api", chatRouter);
  app.use("/api", passRouter);
  app.use("/api", billingRouter);
  app.use("/api", devRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
