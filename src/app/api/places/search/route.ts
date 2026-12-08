import { searchSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { SearchHistory } from "@/server/models";
import { assertBillingOk, chargeUsage } from "@/server/services/billing.service";
import { annotateExisting } from "@/server/services/lead.service";
import { requireCredential } from "@/server/services/credential.service";
import { searchPlaces } from "@/server/services/places.service";

export const POST = authed({ feature: "lead_search", rateLimit: { limit: 60, windowSec: 60 } }, async ({ req, user }) => {
  const input = await parseBody(req, searchSchema);
  // A new search is billed; loading more results of the same search is free.
  if (!input.pageToken) await assertBillingOk(user);
  const { apiKey } = await requireCredential("google_places", user);
  const { searchId, results, nextPageToken } = await searchPlaces(apiKey, {
    query: input.query,
    category: input.category,
    center: { lat: input.location.lat, lng: input.location.lng },
    radiusKm: input.radiusKm,
    pageToken: input.pageToken,
    searchId: input.searchId,
  });
  const annotated = await annotateExisting(results, user.id);
  if (!input.pageToken) {
    await SearchHistory.create({
      user: user.id,
      query: input.query,
      category: input.category,
      location: input.location,
      radiusKm: input.radiusKm,
      resultCount: annotated.length,
    });
    await chargeUsage({ company: user.company, user: user.id, kind: "lead_search", meta: { query: input.query, results: annotated.length } });
  }
  return { searchId, results: annotated, nextPageToken, center: { lat: input.location.lat, lng: input.location.lng } };
});
