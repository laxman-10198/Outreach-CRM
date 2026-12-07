import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { resolveCredential } from "@/server/services/credential.service";
import { reverseGeocode } from "@/server/services/places.service";

const q = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

/** Turns a dropped pin or the browser's current position into a readable place name for the location box. */
export const GET = authed({ feature: "lead_search", rateLimit: { limit: 60, windowSec: 60 } }, async ({ req, user }) => {
  const { lat, lng } = parseQuery(req, q);
  const cred = await resolveCredential("google_places", user).catch(() => null);
  const key = (cred?.values as { apiKey?: string } | undefined)?.apiKey ?? null;
  return await reverseGeocode(key, lat, lng);
});
