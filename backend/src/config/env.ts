import { config } from "dotenv";
import { z } from "zod";

config();

const optionalNonEmptyString = z.preprocess((value) => {
  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}, z.string().min(1).optional());

const boolFromEnv = z.preprocess((value) => {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "y", "on"].includes(normalized)) {
      return true;
    }

    if (["false", "0", "no", "n", "off", ""].includes(normalized)) {
      return false;
    }
  }

  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  MONGODB_URI: z.string().min(1),
  REDIS_URL: z.string().min(1),
  REDIS_REQUIRED: boolFromEnv.default(false),
  DEV_AUTH_ENABLED: boolFromEnv.default(true),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default("7d"),
  AI_MODE: z.enum(["mock", "live"]).default("mock"),
  AI_DEFAULT_MODEL: z.string().default("gpt-4o-mini"),
  AI_CONTEXT_WINDOW_MESSAGES: z.coerce.number().int().positive().default(20),
  AI_SYSTEM_PROMPT: optionalNonEmptyString,
  OPENAI_API_KEY: optionalNonEmptyString,
  ANTHROPIC_API_KEY: optionalNonEmptyString,
  AI_ENABLE_MOCK_FALLBACK: boolFromEnv.default(true),
  AI_STREAM_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  AI_RETRY_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  AI_RETRY_BASE_DELAY_MS: z.coerce.number().int().positive().default(250),
  AI_CIRCUIT_BREAKER_FAILURE_THRESHOLD: z.coerce.number().int().positive().default(5),
  AI_CIRCUIT_BREAKER_COOLDOWN_MS: z.coerce.number().int().positive().default(30000),
  AI_ENABLE_PROMPT_CACHE: boolFromEnv.default(true),
  AI_PROMPT_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  STRIPE_SECRET_KEY: optionalNonEmptyString,
  STRIPE_WEBHOOK_SECRET: optionalNonEmptyString,
  STRIPE_PRICE_ID: optionalNonEmptyString,
  STRIPE_SUCCESS_URL: z.string().url().default("http://localhost:5173/?checkout=success"),
  STRIPE_CANCEL_URL: z.string().url().default("http://localhost:5173/?checkout=cancel"),
  PASS_DURATION_HOURS: z.coerce.number().int().positive().default(2),
  PASS_DEFAULT_TOKEN_LIMIT: z.coerce.number().int().positive().default(100000),
  FREE_PASS_TOKEN: optionalNonEmptyString,
  STRIPE_EVENT_IDEMPOTENCY_TTL_SECONDS: z.coerce.number().int().positive().default(1209600),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment: ${parsed.error.message}`);
}

export const env = parsed.data;
