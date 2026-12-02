import { randomUUID } from "node:crypto";
import { PLACE_CATEGORIES } from "@/lib/constants";
import type { LocationSuggestion, PlaceResult } from "@/lib/types";
import { env } from "../lib/env";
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

function apiKey() {
  const key = env().GOOGLE_PLACES_API_KEY;
  if (!key) throw new HttpError(503, "Google Places API is not configured. Set GOOGLE_PLACES_API_KEY.");
  return key;
}

async function placesFetch<T>(path: string, init: RequestInit & { fieldMask: string }): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey(),
      "X-Goog-FieldMask": init.fieldMask,
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string } };
    const msg = body.error?.message ?? `Places API error ${res.status}`;
    throw new ProviderError(`Google Places: ${msg}`, res.status === 429 || res.status >= 500, res.status);
  }
  return res.json() as Promise<T>;
}

type GPlace = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  addressComponents?: { longText: string; shortText: string; types: string[] }[];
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
    const c = p.addressComponents?.find((x) => x.types.includes(type));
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

export async function searchPlaces(input: {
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

  const data = await placesFetch<{ places?: GPlace[]; nextPageToken?: string }>("/places:searchText", {
    method: "POST",
    body: JSON.stringify(body),
    fieldMask: SEARCH_FIELDS,
  });

  // Text Search only *biases* toward the circle; enforce the radius the admin chose.
  const results = (data.places ?? [])
    .map((p) => mapPlace(p, input.center))
    .filter((r) => r.distanceKm == null || r.distanceKm <= input.radiusKm)
    .filter((r) => r.businessStatus !== "CLOSED_PERMANENTLY");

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

export async function autocompleteLocation(input: string, sessionToken?: string): Promise<LocationSuggestion[]> {
  const data = await placesFetch<{
    suggestions?: { placePrediction?: { placeId: string; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } }; text?: { text: string } } }[];
  }>("/places:autocomplete", {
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

export async function placeLocation(placeId: string, sessionToken?: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(placeId)) throw new HttpError(400, "Invalid place id");
  const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : "";
  const p = await placesFetch<{ location?: { latitude: number; longitude: number }; formattedAddress?: string; displayName?: { text: string } }>(
    `/places/${placeId}${qs}`,
    { method: "GET", fieldMask: "location,formattedAddress,displayName" },
  );
  if (!p.location) throw new HttpError(404, "Location not found");
  return { lat: p.location.latitude, lng: p.location.longitude, label: p.formattedAddress ?? p.displayName?.text ?? "" };
}

/** Resolves a Places photo to its short-lived public URL. The API key stays on the server. */
export async function photoUrl(name: string, maxWidth = 400): Promise<string> {
  if (!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)) throw new HttpError(400, "Invalid photo name");
  const cacheKey = `photo:${name}:${maxWidth}`;
  const r = redis();
  const hit = await r.get(cacheKey).catch(() => null);
  if (hit) return hit;
  const res = await fetch(`${BASE}/${name}/media?maxWidthPx=${maxWidth}&skipHttpRedirect=true`, {
    headers: { "X-Goog-Api-Key": apiKey() },
    cache: "no-store",
  });
  if (!res.ok) throw new ProviderError("Photo unavailable", false, res.status);
  const { photoUri } = (await res.json()) as { photoUri: string };
  await r.set(cacheKey, photoUri, "EX", 60 * 60 * 6).catch(() => {});
  return photoUri;
}
