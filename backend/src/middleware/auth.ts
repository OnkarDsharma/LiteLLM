import type { NextFunction, Response } from "express";

import type { AuthenticatedRequest } from "../types/express.js";
import { HttpError } from "../utils/httpError.js";
import { verifyAccessToken } from "../utils/jwt.js";

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }

  const pairs = cookieHeader.split(";");
  const out: Record<string, string> = {};

  for (const pair of pairs) {
    const [rawKey, ...rawValue] = pair.trim().split("=");
    if (!rawKey) {
      continue;
    }

    out[rawKey] = decodeURIComponent(rawValue.join("="));
  }

  return out;
}

function extractToken(req: AuthenticatedRequest): string | null {
  const authHeader = req.header("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }

  const cookies = parseCookies(req.header("cookie"));
  return cookies.accessToken ?? null;
}

export function requireAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);

  if (!token) {
    next(new HttpError(401, "Authentication required", "AUTH_REQUIRED"));
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = {
      userId: payload.sub,
      email: payload.email,
    };
    next();
  } catch {
    next(new HttpError(401, "Invalid token", "INVALID_TOKEN"));
  }
}
