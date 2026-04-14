import { PassStatus } from "@prisma/client";

import { prisma } from "../config/prisma.js";
import { getUsedTokens } from "./tokenUsageService.js";

export type PassValidationReason =
  | "NO_PASS"
  | "FORBIDDEN"
  | "INACTIVE"
  | "EXPIRED"
  | "TOKEN_LIMIT_REACHED";

export type PassValidationResult =
  | {
      ok: true;
      pass: {
        id: string;
        userId: string;
        endTime: Date;
        tokenLimit: number;
        tokensUsed: number;
      };
    }
  | {
      ok: false;
      reason: PassValidationReason;
    };

export async function validatePassAccess(userId: string, passId: string): Promise<PassValidationResult> {
  const pass = await prisma.pass.findUnique({
    where: { id: passId },
  });

  if (!pass) {
    return { ok: false, reason: "NO_PASS" };
  }

  if (pass.userId !== userId) {
    return { ok: false, reason: "FORBIDDEN" };
  }

  if (pass.status !== PassStatus.ACTIVE) {
    return { ok: false, reason: "INACTIVE" };
  }

  const now = new Date();
  if (now >= pass.endTime) {
    return { ok: false, reason: "EXPIRED" };
  }

  const usedTokens = await getUsedTokens(pass.id, pass.tokensUsed);
  if (usedTokens >= pass.tokenLimit) {
    return { ok: false, reason: "TOKEN_LIMIT_REACHED" };
  }

  return {
    ok: true,
    pass: {
      id: pass.id,
      userId: pass.userId,
      endTime: pass.endTime,
      tokenLimit: pass.tokenLimit,
      tokensUsed: usedTokens,
    },
  };
}
