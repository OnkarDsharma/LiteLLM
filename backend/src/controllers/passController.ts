import type { Response } from "express";
import { z } from "zod";

import type { AuthenticatedRequest } from "../types/express.js";
import { claimFreePassForUser } from "../services/freePassService.js";
import { getActivePassSummaryForUser } from "../services/passSummaryService.js";
import { HttpError } from "../utils/httpError.js";

const claimFreePassSchema = z.object({
  freeToken: z.string().trim().min(1),
});

export async function getActivePass(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) {
    throw new HttpError(401, "Authentication required", "AUTH_REQUIRED");
  }

  const summary = await getActivePassSummaryForUser(userId);

  if (!summary) {
    res.status(404).json({
      error: {
        code: "NO_ACTIVE_PASS",
        message: "No active pass found",
      },
    });
    return;
  }

  res.status(200).json({
    activePass: summary,
  });
}

export async function postClaimFreePass(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) {
    throw new HttpError(401, "Authentication required", "AUTH_REQUIRED");
  }

  const parsed = claimFreePassSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid request body", "INVALID_BODY");
  }

  try {
    const result = await claimFreePassForUser(userId, parsed.data.freeToken);

    res.status(200).json({
      activePass: result.activePass,
      issued: result.issued,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to claim free pass";
    if (message.toLowerCase().includes("invalid free pass token")) {
      throw new HttpError(403, message, "INVALID_FREE_TOKEN");
    }

    throw new HttpError(503, message, "FREE_PASS_UNAVAILABLE");
  }
}
