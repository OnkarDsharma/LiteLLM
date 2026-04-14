import { createClient } from "redis";

import { env } from "./env.js";

export const redis = createClient({
  url: env.REDIS_URL,
  socket: {
    reconnectStrategy: false,
  },
});

redis.on("error", (error) => {
  console.error("Redis client error", error);
});

let connectPromise: Promise<void> | null = null;

export async function connectRedis(): Promise<void> {
  if (redis.isOpen) {
    return;
  }

  if (!connectPromise) {
    connectPromise = redis
      .connect()
      .then(() => undefined)
      .catch((error) => {
        connectPromise = null;
        throw error;
      });
  }

  await connectPromise;
}
