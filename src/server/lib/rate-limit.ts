import { redis } from "./redis";
import { tooMany } from "./errors";

/**
 * Fixed-window limiter in Redis. Fails open (logs) if Redis is unreachable so
 * an outage doesn't lock everyone out; queues will be down in that case anyway.
 */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  try {
    const r = redis();
    const count = await r.incr(k);
    if (count === 1) await r.expire(k, windowSec);
    if (count > limit) throw tooMany();
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Too many")) throw e;
    console.warn("[rate-limit] redis unavailable, allowing request", (e as Error).message);
  }
}

export function clientIp(headers: Headers) {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}
