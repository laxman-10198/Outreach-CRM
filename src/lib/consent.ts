"use client";

/**
 * Cookie consent state, kept in a first-party cookie (`lx_consent`) so the choice survives sign-out
 * and the idle-timeout cleanup. Essential cookies (session, security, preferences) need no consent;
 * analytics and marketing are off until the visitor turns them on.
 */
export type ConsentCategory = "analytics" | "marketing";
export type Consent = { v: number; analytics: boolean; marketing: boolean; ts: string };

export const CONSENT_COOKIE = "lx_consent";
/** Bump to ask everyone again, e.g. after adding a new tracker. */
export const CONSENT_VERSION = 1;
const MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // re-ask every 6 months

const listeners = new Set<() => void>();
let cache: { raw: string | undefined; value: Consent | null } | null = null;

function readRaw() {
  return document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${CONSENT_COOKIE}=`))
    ?.slice(CONSENT_COOKIE.length + 1);
}

/** `null` = no (valid) choice yet, so the banner shows. Cached so useSyncExternalStore gets a stable value. */
export function readConsent(): Consent | null {
  const raw = readRaw();
  if (cache && cache.raw === raw) return cache.value;
  let value: Consent | null = null;
  try {
    const parsed = raw ? (JSON.parse(decodeURIComponent(raw)) as Partial<Consent>) : null;
    if (parsed && parsed.v === CONSENT_VERSION) {
      value = { v: CONSENT_VERSION, analytics: parsed.analytics === true, marketing: parsed.marketing === true, ts: String(parsed.ts ?? "") };
    }
  } catch {
    value = null;
  }
  cache = { raw, value };
  return value;
}

export function writeConsent(choice: { analytics: boolean; marketing: boolean }) {
  const value: Consent = { v: CONSENT_VERSION, analytics: choice.analytics, marketing: choice.marketing, ts: new Date().toISOString() };
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${encodeURIComponent(JSON.stringify(value))}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  if (!value.analytics) clearCookies(ANALYTICS_COOKIES);
  if (!value.marketing) clearCookies(MARKETING_COOKIES);
  listeners.forEach((l) => l());
}

export function subscribeConsent(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Cookies set by the third-party scripts, removed when consent is refused or withdrawn.
const ANALYTICS_COOKIES = [/^_ga/, /^_gid$/, /^_gat/];
const MARKETING_COOKIES = [/^_gcl_/, /^_fbp$/, /^_fbc$/, /^IDE$/, /^test_cookie$/];

function clearCookies(patterns: RegExp[]) {
  const names = document.cookie.split("; ").map((c) => c.split("=")[0]).filter((n) => patterns.some((p) => p.test(n)));
  // Trackers often set cookies on the parent domain, so try every suffix of the hostname.
  const parts = location.hostname.split(".");
  const domains = [""];
  for (let i = 0; i < parts.length - 1; i++) domains.push(`; Domain=.${parts.slice(i).join(".")}`);
  for (const name of names) for (const d of domains) document.cookie = `${name}=; Path=/; Max-Age=0${d}`;
}
