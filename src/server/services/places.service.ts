import { randomUUID } from "node:crypto";
import { PLACE_CATEGORIES } from "@/lib/constants";
import type { LocationSuggestion, PlaceDetails, PlaceResult } from "@/lib/types";
import { HttpError, ProviderError } from "../lib/errors";
import { redis } from "../lib/redis";
import { leadScore } from "./lead-score";

const BASE = "https://places.googleapis.com/v1";
const SEARCH_TTL = 60 * 60 * 2; // cached results let "Add to CRM" use server data, not client-supplied data

const SEARCH_FIELDS = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.addressComponents",
  "places.location",
  "places.nationalPhoneNumber",
  "places.internationalPhoneNumber",
  "places.websiteUri",
  "places.rating",
  "places.userRatingCount",
  "places.googleMapsUri",
  "places.primaryType",
  "places.primaryTypeDisplayName",
  "places.priceLevel",
  "places.photos",
  "places.businessStatus",
  "places.dineIn",
  "places.takeout",
  "places.delivery",
  "places.curbsidePickup",
  "nextPageToken",
].join(",");

/** Google's error reasons → what to change in Google Cloud Console. */
const PLACES_FIXES: Record<string, string> = {
  SERVICE_DISABLED: "enable \"Places API (New)\" for this key's project in Google Cloud Console → APIs & Services → Library.",
  API_KEY_SERVICE_BLOCKED: "this key's API restrictions don't include \"Places API (New)\". Edit the key and add it.",
  ACCESS_DENIED: "Google Cloud refused this project. Enable \"Places API (New)\" (not only the legacy \"Places API\") and link a billing account to the project.",
  BILLING_DISABLED: "turn on billing for this key's Google Cloud project.",
  API_KEY_INVALID: "the key is wrong or deleted. Copy it again from Google Cloud Console → Credentials.",
  API_KEY_HTTP_REFERRER_BLOCKED: "the key is restricted to websites (HTTP referrers). Server calls need Application restriction \"None\" or \"IP addresses\".",
  API_KEY_IP_ADDRESS_BLOCKED: "the key's IP restriction doesn't include this server's IP address.",
  API_KEY_ANDROID_APP_BLOCKED: "the key is restricted to Android apps. Use Application restriction \"None\" or \"IP addresses\".",
  API_KEY_IOS_APP_BLOCKED: "the key is restricted to iOS apps. Use Application restriction \"None\" or \"IP addresses\".",
};

/** The caller resolves the key (Super Admin's → .env → the user's own) via credential.service. */
async function placesFetch<T>(key: string, path: string, init: RequestInit & { fieldMask: string }): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": init.fieldMask,
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string; details?: { reason?: string; metadata?: Record<string, string> }[] };
    };
    const reason = body.error?.details?.find((d) => d.reason)?.reason;
    if (process.env.NODE_ENV !== "production") console.warn("[places] Google error", res.status, JSON.stringify(body.error));
    const msg = body.error?.message ?? `Places API error ${res.status}`;
    const fix = reason ? PLACES_FIXES[reason] : undefined;
    throw new ProviderError(`Google Places: ${msg}${fix ? ` — ${fix}` : reason ? ` (${reason})` : ""}`, res.status === 429 || res.status >= 500, res.status);
  }
  return res.json() as Promise<T>;
}

type GPlace = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  // Google omits `types` (and sometimes the texts) on some components, e.g. for many addresses in India.
  addressComponents?: { longText?: string; shortText?: string; types?: string[] }[];
  location?: { latitude: number; longitude: number };
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  primaryType?: string;
  primaryTypeDisplayName?: { text: string };
  priceLevel?: string;
  photos?: { name: string }[];
  businessStatus?: string;
  dineIn?: boolean;
  takeout?: boolean;
  delivery?: boolean;
  curbsidePickup?: boolean;
};

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function mapPlace(p: GPlace, center: { lat: number; lng: number }): PlaceResult {
  const comp = (type: string, short = false) => {
    const c = p.addressComponents?.find((x) => x?.types?.includes(type));
    return c ? (short ? c.shortText : c.longText) : undefined;
  };
  const lat = p.location?.latitude;
  const lng = p.location?.longitude;
  const base: Omit<PlaceResult, "score"> = {
    placeId: p.id,
    name: p.displayName?.text ?? "Unnamed business",
    category: p.primaryTypeDisplayName?.text,
    primaryType: p.primaryType,
    address: p.formattedAddress,
    city: comp("locality") ?? comp("postal_town") ?? comp("administrative_area_level_2"),
    state: comp("administrative_area_level_1", true),
    country: comp("country"),
    countryCode: comp("country", true),
    postalCode: comp("postal_code"),
    lat,
    lng,
    phone: p.nationalPhoneNumber,
    internationalPhone: p.internationalPhoneNumber,
    website: p.websiteUri,
    rating: p.rating,
    reviewCount: p.userRatingCount,
    priceLevel: p.priceLevel,
    googleMapsUrl: p.googleMapsUri,
    photoName: p.photos?.[0]?.name,
    businessStatus: p.businessStatus,
    serviceOptions: { dineIn: p.dineIn, takeout: p.takeout, delivery: p.delivery, curbsidePickup: p.curbsidePickup },
    distanceKm: lat != null && lng != null ? Math.round(haversineKm(center, { lat, lng }) * 10) / 10 : undefined,
  };
  return { ...base, score: leadScore(base) };
}

export async function searchPlaces(key: string, input: {
  query?: string;
  category?: string;
  center: { lat: number; lng: number };
  radiusKm: number;
  pageToken?: string;
  searchId?: string;
}) {
  const cat = PLACE_CATEGORIES.find((c) => c.type === input.category);
  // "near me" is meaningless server-side — the map location is the "me".
  const cleaned = (input.query ?? "").replace(/\bnear me\b/gi, "").trim();
  const textQuery = cleaned || cat?.label || "business";

  const body: Record<string, unknown> = {
    textQuery,
    pageSize: 20,
    locationBias: {
      circle: {
        center: { latitude: input.center.lat, longitude: input.center.lng },
        radius: Math.min(input.radiusKm * 1000, 50000),
      },
    },
  };
  if (cat) body.includedType = cat.type;
  if (input.pageToken) body.pageToken = input.pageToken;

  const data = await placesFetch<{ places?: GPlace[]; nextPageToken?: string }>(key, "/places:searchText", {
    method: "POST",
    body: JSON.stringify(body),
    fieldMask: SEARCH_FIELDS,
  });

  // Text Search only *biases* toward the circle; enforce the radius the admin chose.
  const results = (data.places ?? [])
    .filter((p) => p?.id)
    .map((p) => mapPlace(p, input.center))
    .filter((r) => r.distanceKm == null || r.distanceKm <= input.radiusKm)
    .filter((r) => r.businessStatus !== "CLOSED_PERMANENTLY")
    // Only businesses we can actually reach: a phone number, email or website.
    .filter((r) => Boolean(r.phone || r.internationalPhone || r.email || r.website));

  const searchId = input.searchId ?? randomUUID();
  await cacheResults(searchId, results);
  return { searchId, results, nextPageToken: data.nextPageToken };
}

async function cacheResults(searchId: string, results: PlaceResult[]) {
  if (!results.length) return;
  const key = `search:${searchId}`;
  const r = redis();
  await r.hset(key, Object.fromEntries(results.map((p) => [p.placeId, JSON.stringify(p)])));
  await r.expire(key, SEARCH_TTL);
}

export async function getCachedResults(searchId: string, placeIds: string[]): Promise<PlaceResult[]> {
  if (!placeIds.length) return [];
  const raw = await redis().hmget(`search:${searchId}`, ...placeIds);
  const found = raw.filter((x): x is string => Boolean(x)).map((x) => JSON.parse(x) as PlaceResult);
  if (!found.length) throw new HttpError(410, "These search results have expired. Run the search again.");
  return found;
}

export async function autocompleteLocation(key: string, input: string, sessionToken?: string): Promise<LocationSuggestion[]> {
  const data = await placesFetch<{
    suggestions?: { placePrediction?: { placeId: string; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } }; text?: { text: string } } }[];
  }>(key, "/places:autocomplete", {
    method: "POST",
    body: JSON.stringify({ input, sessionToken, includedPrimaryTypes: ["(regions)"] }),
    fieldMask:
      "suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.text",
  });
  return (data.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({
      placeId: p.placeId,
      main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
      secondary: p.structuredFormat?.secondaryText?.text,
    }));
}

export async function placeLocation(key: string, placeId: string, sessionToken?: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(placeId)) throw new HttpError(400, "Invalid place id");
  const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : "";
  const p = await placesFetch<{ location?: { latitude: number; longitude: number }; formattedAddress?: string; displayName?: { text: string } }>(
    key,
    `/places/${placeId}${qs}`,
    { method: "GET", fieldMask: "location,formattedAddress,displayName" },
  );
  if (!p.location) throw new HttpError(404, "Location not found");
  return { lat: p.location.latitude, lng: p.location.longitude, label: p.formattedAddress ?? p.displayName?.text ?? "" };
}

// ─── Place details (the full card: photos, hours, summary, reviews) ─────────
const DETAILS_FIELDS = [
  "id",
  "regularOpeningHours.weekdayDescriptions",
  "currentOpeningHours.openNow",
  "photos",
  "editorialSummary",
  "reviews",
  "types",
  "primaryTypeDisplayName",
  "businessStatus",
].join(",");

type GDetails = {
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  currentOpeningHours?: { openNow?: boolean };
  photos?: { name: string; authorAttributions?: { displayName?: string }[] }[];
  editorialSummary?: { text?: string };
  reviews?: { rating?: number; text?: { text?: string }; relativePublishTimeDescription?: string; authorAttribution?: { displayName?: string; photoUri?: string } }[];
  types?: string[];
  primaryTypeDisplayName?: { text?: string };
  businessStatus?: string;
};

/** Extra details for one place, cached for 12 hours so re-opening a card costs nothing. */
export async function placeDetails(key: string, placeId: string): Promise<PlaceDetails> {
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) throw new HttpError(400, "Invalid place id");
  const cacheKey = `place-details:${placeId}`;
  const r = redis();
  const hit = await r.get(cacheKey).catch(() => null);
  if (hit) return JSON.parse(hit) as PlaceDetails;
  const d = await placesFetch<GDetails>(key, `/places/${placeId}`, { method: "GET", fieldMask: DETAILS_FIELDS });
  const details: PlaceDetails = {
    placeId,
    openNow: d.currentOpeningHours?.openNow,
    hours: d.regularOpeningHours?.weekdayDescriptions ?? [],
    photos: (d.photos ?? []).slice(0, 8).map((p) => ({ name: p.name, author: p.authorAttributions?.[0]?.displayName })),
    summary: d.editorialSummary?.text,
    reviews: (d.reviews ?? []).slice(0, 5).map((rv) => ({
      author: rv.authorAttribution?.displayName ?? "Google user",
      rating: rv.rating,
      text: rv.text?.text,
      when: rv.relativePublishTimeDescription,
    })),
    types: (d.types ?? []).filter((t) => !["point_of_interest", "establishment"].includes(t)).slice(0, 8),
    businessStatus: d.businessStatus,
  };
  await r.set(cacheKey, JSON.stringify(details), "EX", 60 * 60 * 12).catch(() => {});
  return details;
}

/** Resolves a Places photo to its short-lived public URL. The API key stays on the server. */
export async function photoUrl(key: string, name: string, maxWidth = 400): Promise<string> {
  if (!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)) throw new HttpError(400, "Invalid photo name");
  const cacheKey = `photo:${name}:${maxWidth}`;
  const r = redis();
  const hit = await r.get(cacheKey).catch(() => null);
  if (hit) return hit;
  const res = await fetch(`${BASE}/${name}/media?maxWidthPx=${maxWidth}&skipHttpRedirect=true`, {
    headers: { "X-Goog-Api-Key": key },
    cache: "no-store",
  });
  if (!res.ok) throw new ProviderError("Photo unavailable", false, res.status);
  const { photoUri } = (await res.json()) as { photoUri: string };
  await r.set(cacheKey, photoUri, "EX", 60 * 60 * 6).catch(() => {});
  return photoUri;
}

// ─── Reverse geocoding (pin / current location → readable place name) ─────────

type Part = { long_name?: string; short_name?: string; types?: string[] };
const REVERSE_TTL = 60 * 60 * 24 * 30;

/** "Dwarka Sector 21, New Delhi, India" style label: area, city, country, skipping repeats and blanks. */
function shortLabel(parts: (string | undefined)[]) {
  const seen = new Set<string>();
  return parts
    .map((p) => p?.trim())
    // Drop plus codes and block/plot codes such as "VP263" or "7JWV+R5": digits and no lowercase letters.
    .filter((p) => !(p && /\d/.test(p) && !/[a-z]/.test(p)) && !p?.includes("+"))
    .filter((p): p is string => !!p && !seen.has(p.toLowerCase()) && !!seen.add(p.toLowerCase()))
    .slice(0, 3)
    .join(", ");
}

async function googleReverse(key: string, lat: number, lng: number): Promise<string | null> {
  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=en&key=${encodeURIComponent(key)}`;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!res.ok) return null;
  const data = (await res.json()) as { status: string; error_message?: string; results?: { formatted_address?: string; address_components?: Part[] }[] };
  // REQUEST_DENIED when the Geocoding API isn't enabled for this key; the caller falls back to OpenStreetMap.
  if (data.status !== "OK" || !data.results?.length) {
    if (data.status !== "ZERO_RESULTS") console.warn(`[places] Geocoding API: ${data.status}${data.error_message ? ` — ${data.error_message}` : ""} (falling back to OpenStreetMap)`);
    return null;
  }
  const comps = data.results.flatMap((r) => r.address_components ?? []);
  const find = (...types: string[]) => comps.find((c) => types.some((t) => c.types?.includes(t)))?.long_name;
  const label = shortLabel([
    find("sublocality_level_2", "neighborhood") ?? find("sublocality_level_1", "sublocality"),
    find("locality", "postal_town", "administrative_area_level_2"),
    find("country"),
  ]);
  return label || data.results[0].formatted_address || null;
}

async function osmReverse(lat: number, lng: number): Promise<string | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`;
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
    headers: { "User-Agent": "LeadCRM-reverse-geocoder/1.0", "Accept-Language": "en" },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { display_name?: string; address?: Record<string, string> };
  const a = data.address ?? {};
  const label = shortLabel([
    a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district ?? a.village,
    a.city ?? a.town ?? a.municipality ?? a.county ?? a.state_district,
    a.country,
  ]);
  return label || data.display_name || null;
}

/** Readable name for a point. Tries Google (if a key is given), then OpenStreetMap. Cached ~30 days per ~10 m cell. */
export async function reverseGeocode(
  key: string | null,
  lat: number,
  lng: number,
): Promise<{ label: string | null; source: "google" | "openstreetmap" | "cache" | null }> {
  const cacheKey = `revgeo:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = await redis().get(cacheKey);
  if (cached) return { label: cached, source: "cache" };
  let label: string | null = null;
  let source: "google" | "openstreetmap" | null = null;
  if (key) {
    label = await googleReverse(key, lat, lng).catch(() => null);
    if (label) source = "google";
  }
  if (!label) {
    label = await osmReverse(lat, lng).catch(() => null);
    if (label) source = "openstreetmap";
  }
  if (label) await redis().set(cacheKey, label, "EX", REVERSE_TTL);
  return { label, source };
}
