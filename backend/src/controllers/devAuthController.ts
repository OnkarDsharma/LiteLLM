import type { Request, Response } from "express";
import { z } from "zod";

import { env } from "../config/env.js";
import { signAccessToken } from "../utils/jwt.js";

const devLoginSchema = z.object({
  userId: z.string().trim().min(3).max(64).default("dev-user"),
  email: z.string().email().optional(),
});

export async function postDevLogin(req: Request, res: Response): Promise<void> {
  if (!env.DEV_AUTH_ENABLED) {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Dev login endpoint is disabled",
      },
    });
    return;
  }

  const parsed = devLoginSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_BODY",
        message: "Invalid request body",
      },
    });
    return;
  }

  const token = signAccessToken({
    sub: parsed.data.userId,
    email: parsed.data.email,
  });

  res.status(200).json({
    token,
    userId: parsed.data.userId,
  });
}
