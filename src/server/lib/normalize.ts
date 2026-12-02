import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

/**
 * E.164 normalisation. National-format numbers ("(212) 555 0147") need a region:
 * the business's country code if known, else DEFAULT_PHONE_REGION (e.g. "US", "IN").
 */
export function normalizePhone(raw?: string | null, country?: string | null): string | undefined {
  if (!raw) return undefined;
  const region = (country && country.length === 2 ? country : process.env.DEFAULT_PHONE_REGION || "")?.toUpperCase();
  const p = parsePhoneNumberFromString(raw, (region as CountryCode) || undefined);
  if (p?.isValid()) return p.number; // E.164
  const digits = raw.replace(/[^\d+]/g, "");
  return digits.length >= 8 ? digits : undefined;
}

export function normalizeEmail(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const e = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : undefined;
}

/**
 * Domains shared by many unrelated businesses — never used for de-duplication,
 * otherwise every business with a Facebook page would merge into one.
 */
const SHARED_DOMAINS = new Set([
  "facebook.com", "instagram.com", "twitter.com", "x.com", "linkedin.com", "youtube.com", "tiktok.com",
  "linktr.ee", "google.com", "business.site", "sites.google.com", "wixsite.com", "wordpress.com",
  "blogspot.com", "yelp.com", "tripadvisor.com", "zomato.com", "swiggy.com", "ubereats.com",
  "doordash.com", "grubhub.com", "opentable.com", "booking.com", "squarespace.com", "godaddysites.com",
  "weebly.com", "toasttab.com", "square.site", "carrd.co", "wa.me", "whatsapp.com",
]);

export function websiteDomain(url?: string | null): string | undefined {
  if (!url) return undefined;
  try {
    const host = new URL(url.startsWith("http") ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
    if (!host.includes(".")) return undefined;
    for (const d of SHARED_DOMAINS) if (host === d || host.endsWith(`.${d}`)) return undefined;
    return host;
  } catch {
    return undefined;
  }
}

export function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
