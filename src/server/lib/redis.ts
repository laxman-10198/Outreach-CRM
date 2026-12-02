import { Redis } from "ioredis";
import { env } from "./env";

const g = globalThis as unknown as { __redis?: Redis };

/** Shared client for app-level use (rate limits, caches, quotas). */
export function redis(): Redis {
  if (!g.__redis) {
    g.__redis = new Redis(env().REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: false });
    g.__redis.on("error", (e) => console.error("[redis]", e.message));
  }
  return g.__redis;
}

/** BullMQ requires maxRetriesPerRequest: null on its connections. */
export function bullConnection(): Redis {
  return new Redis(env().REDIS_URL, { maxRetriesPerRequest: null });
}
