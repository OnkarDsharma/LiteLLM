import jwt from "jsonwebtoken";

import { env } from "../config/env.js";

export type AccessTokenPayload = {
  sub: string;
  email?: string;
};

export function signAccessToken(payload: AccessTokenPayload): string {
  const expiresIn: jwt.SignOptions["expiresIn"] = env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"];

  return jwt.sign(payload, env.JWT_SECRET, { expiresIn });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);

  if (typeof decoded !== "object" || decoded === null || typeof decoded.sub !== "string") {
    throw new Error("Invalid token payload");
  }

  return {
    sub: decoded.sub,
    email: typeof decoded.email === "string" ? decoded.email : undefined,
  };
}
