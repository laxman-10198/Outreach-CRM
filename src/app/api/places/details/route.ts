import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { requireCredential } from "@/server/services/credential.service";
import { placeDetails } from "@/server/services/places.service";

const q = z.object({ placeId: z.string().min(10).max(300) });

/** Full Google details for a search result or a lead's business: photos, opening hours, summary, reviews. */
export const GET = authed({ feature: ["lead_search", "leads"], rateLimit: { limit: 120, windowSec: 60 } }, async ({ req, user }) => {
  const { placeId } = parseQuery(req, q);
  const { apiKey } = await requireCredential("google_places", user);
  return placeDetails(apiKey, placeId);
});
