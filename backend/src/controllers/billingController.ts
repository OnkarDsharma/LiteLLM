import type { Response } from "express";

import { createCheckoutSession } from "../services/billingService.js";
import type { AuthenticatedRequest } from "../types/express.js";
import { HttpError } from "../utils/httpError.js";

export async function postCreateCheckoutSession(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) {
    throw new HttpError(401, "Authentication required", "AUTH_REQUIRED");
  }

  try {
    const url = await createCheckoutSession({
      userId,
      userEmail: req.user?.email,
    });

    res.status(200).json({
      checkoutUrl: url,
    });
  } catch (error) {
    throw new HttpError(503, error instanceof Error ? error.message : "Checkout unavailable", "BILLING_UNAVAILABLE");
  }
}
