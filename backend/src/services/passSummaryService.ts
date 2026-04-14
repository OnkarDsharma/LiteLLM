import { PassStatus } from "@prisma/client";

import { prisma } from "../config/prisma.js";
import { getUsedTokens } from "./tokenUsageService.js";

export type ActivePassSummary = {
  id: string;
  status: PassStatus;
  startTime: string;
  endTime: string;
  tokenLimit: number;
  tokensUsed: number;
  tokensRemaining: number;
  secondsRemaining: number;
};

export async function getActivePassSummaryForUser(userId: string): Promise<ActivePassSummary | null> {
  const now = new Date();

  const pass = await prisma.pass.findFirst({
    where: {
      userId,
      status: PassStatus.ACTIVE,
      endTime: {
        gt: now,
      },
    },
    orderBy: {
      endTime: "asc",
    },
  });

  if (!pass) {
    return null;
  }

  const tokensUsed = await getUsedTokens(pass.id, pass.tokensUsed);
  const tokensRemaining = Math.max(0, pass.tokenLimit - tokensUsed);
  const secondsRemaining = Math.max(0, Math.floor((pass.endTime.getTime() - now.getTime()) / 1000));

  return {
    id: pass.id,
    status: pass.status,
    startTime: pass.startTime.toISOString(),
    endTime: pass.endTime.toISOString(),
    tokenLimit: pass.tokenLimit,
    tokensUsed,
    tokensRemaining,
    secondsRemaining,
  };
}
