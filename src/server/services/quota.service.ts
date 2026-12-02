import { redis } from "../lib/redis";

/**
 * Per-account daily send caps. These keep you *within* provider limits
 * (Gmail/Workspace daily limits, your Meta messaging tier) — they are never
 * used to spread sends out to dodge a provider restriction.
 */
const day = () => new Date().toISOString().slice(0, 10);
const key = (kind: "email" | "wa", accountId: string) => `quota:${kind}:${accountId}:${day()}`;

export async function usedToday(kind: "email" | "wa", accountId: string) {
  return Number((await redis().get(key(kind, accountId))) ?? 0);
}

/** Reserves up to `n` sends. Returns how many were granted (0 = cap reached). */
export async function reserveQuota(kind: "email" | "wa", accountId: string, limit: number, n = 1) {
  const k = key(kind, accountId);
  const r = redis();
  const after = await r.incrby(k, n);
  if (after === n) await r.expire(k, 60 * 60 * 48);
  const granted = Math.max(0, Math.min(n, limit - (after - n)));
  if (granted < n) await r.decrby(k, n - granted);
  return granted;
}

export async function releaseQuota(kind: "email" | "wa", accountId: string, n = 1) {
  if (n > 0) await redis().decrby(key(kind, accountId), n);
}

export function nextUtcMidnight() {
  const d = new Date();
  d.setUTCHours(24, 0, 30, 0);
  return d;
}
