import { EventEmitter } from "node:events";
import { Redis } from "ioredis";
import { env } from "../lib/env";
import { redis } from "../lib/redis";

/**
 * Real-time updates: the web app, webhooks and the worker publish small events on Redis; each web process keeps
 * one subscriber and fans events out to its open Server-Sent Event streams (/api/events).
 * Events only carry ids. Browsers re-fetch through the normal, permission-checked APIs, so nothing private leaks.
 */

export type RealtimeEvent = {
  /** Company the event belongs to (null = platform). Only that company's users (and the Super Admin) receive it. */
  company: string | null;
  /** Limit to these users (e.g. a notification). Omitted = everyone in the company. */
  users?: string[];
  kind: "conversation" | "message" | "notification";
  conversationId?: string;
};

const CHANNEL = "crm:realtime";

/** Never throws: a lost real-time event only delays an update (clients also poll). */
export async function publish(event: RealtimeEvent) {
  try {
    await redis().publish(CHANNEL, JSON.stringify(event));
  } catch (e) {
    console.error("[realtime] publish failed", (e as Error).message);
  }
}

const g = globalThis as unknown as { __rtBus?: EventEmitter; __rtSub?: Redis };

/** Process-wide bus fed by a single Redis subscription. */
export function realtimeBus(): EventEmitter {
  if (g.__rtBus) return g.__rtBus;
  const bus = new EventEmitter();
  bus.setMaxListeners(0);
  const sub = new Redis(env().REDIS_URL, { maxRetriesPerRequest: null });
  sub.on("error", (e) => console.error("[realtime] subscriber", e.message));
  sub.subscribe(CHANNEL).catch((e) => console.error("[realtime] subscribe failed", e.message));
  sub.on("message", (_ch, raw) => {
    try {
      bus.emit("event", JSON.parse(raw) as RealtimeEvent);
    } catch {
      // ignore malformed
    }
  });
  g.__rtBus = bus;
  g.__rtSub = sub;
  return bus;
}

/** Whether a signed-in user should receive this event. */
export function shouldDeliver(e: RealtimeEvent, u: { id: string; role: string; company: string | null }) {
  // The Super Admin sees every chat, so gets every chat update (but only their own notifications).
  if (u.role === "SUPER_ADMIN" && e.kind !== "notification") return true;
  if (e.users && !e.users.includes(u.id)) return false;
  if (u.role === "SUPER_ADMIN") return true;
  return e.company != null && e.company === u.company;
}
