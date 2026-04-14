import { PassStatus } from "@prisma/client";

import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { getActivePassSummaryForUser, type ActivePassSummary } from "./passSummaryService.js";

export type ClaimFreePassResult = {
  activePass: ActivePassSummary;
  issued: boolean;
};

export async function claimFreePassForUser(userId: string, freeToken: string): Promise<ClaimFreePassResult> {
  if (!env.FREE_PASS_TOKEN) {
    throw new Error("FREE_PASS_TOKEN is not configured");
  }

  if (freeToken !== env.FREE_PASS_TOKEN) {
    throw new Error("Invalid free pass token");
  }

  const existing = await getActivePassSummaryForUser(userId);
  if (existing) {
    return {
      activePass: existing,
      issued: false,
    };
  }

  const now = new Date();
  const end = new Date(now.getTime() + env.PASS_DURATION_HOURS * 60 * 60 * 1000);

  await prisma.user.upsert({
    where: { id: userId },
    create: {
      id: userId,
      email: `${userId}@local.user`,
    },
    update: {},
  });

  await prisma.pass.create({
    data: {
      userId,
      startTime: now,
      endTime: end,
      tokenLimit: env.PASS_DEFAULT_TOKEN_LIMIT,
      status: PassStatus.ACTIVE,
    },
  });

  const summary = await getActivePassSummaryForUser(userId);
  if (!summary) {
    throw new Error("Failed to issue free pass");
  }

  return {
    activePass: summary,
    issued: true,
  };
}
