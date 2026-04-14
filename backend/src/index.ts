import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectMongo } from "./config/mongo.js";
import { prisma } from "./config/prisma.js";
import { connectRedis, redis } from "./config/redis.js";

async function bootstrap(): Promise<void> {
  await connectMongo();

  try {
    await connectRedis();
  } catch (error) {
    if (env.REDIS_REQUIRED) {
      throw error;
    }

    console.warn("Redis unavailable; continuing without Redis cache", error);
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`Backend listening on port ${env.PORT}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((error) => {
  console.error("Failed to start backend", error);
  process.exit(1);
});
