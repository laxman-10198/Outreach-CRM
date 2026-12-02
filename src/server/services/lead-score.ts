/** 0–100 heuristic: how reachable and established a business looks. */
export function leadScore(b: {
  rating?: number | null;
  reviewCount?: number | null;
  phone?: string | null;
  website?: string | null;
  email?: string | null;
  businessStatus?: string | null;
}) {
  let s = 20;
  const r = b.rating ?? 0;
  if (r >= 4.5) s += 25;
  else if (r >= 4) s += 18;
  else if (r >= 3.5) s += 10;
  const n = b.reviewCount ?? 0;
  if (n >= 500) s += 20;
  else if (n >= 100) s += 15;
  else if (n >= 20) s += 8;
  if (b.phone) s += 12;
  if (b.website) s += 10;
  if (b.email) s += 13;
  if (b.businessStatus && b.businessStatus !== "OPERATIONAL") s -= 20;
  return Math.max(0, Math.min(100, s));
}
