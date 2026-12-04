"use client";

/**
 * Remembers the last Lead Search location in an essential preferences cookie, so the map opens where the
 * user last searched while the browser's current position is being looked up.
 */
export type SavedLocation = { label: string; lat: number; lng: number };

const COOKIE = "lx_last_location";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export function readLastLocation(): SavedLocation | null {
  const raw = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as Partial<SavedLocation>;
    const ok = typeof v.lat === "number" && typeof v.lng === "number" && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180;
    return ok ? { label: String(v.label ?? "Last location").slice(0, 120), lat: v.lat!, lng: v.lng! } : null;
  } catch {
    return null;
  }
}

export function saveLastLocation(loc: SavedLocation) {
  const value = encodeURIComponent(JSON.stringify({ label: loc.label.slice(0, 120), lat: +loc.lat.toFixed(5), lng: +loc.lng.toFixed(5) }));
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${value}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}
