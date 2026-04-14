import { Router } from "express";

import { postCreateCheckoutSession } from "../controllers/billingController.js";
import { requireAuth } from "../middleware/auth.js";

const billingRouter = Router();

billingRouter.post("/billing/checkout-session", requireAuth, async (req, res, next) => {
  try {
    await postCreateCheckoutSession(req, res);
  } catch (error) {
    next(error);
  }
});

export { billingRouter };
