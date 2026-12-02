import { importPlacesSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { env } from "@/server/lib/env";
import { enqueueEnrichment } from "@/server/queue/queues";
import { importPlaces } from "@/server/services/lead.service";
import { getCachedResults } from "@/server/services/places.service";

/** "Add Selected Leads to CRM" — uses the server-cached search results, never client-supplied business data. */
export const POST = authed({ feature: "lead_search", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user }) => {
  const { searchId, placeIds } = await parseBody(req, importPlacesSchema);
  const places = await getCachedResults(searchId, [...new Set(placeIds)]);
  const result = await importPlaces(places, user.id);
  if (env().ENABLE_EMAIL_ENRICHMENT) await enqueueEnrichment(result.needsEnrichment).catch((e) => console.warn("[enrich] enqueue failed", e.message));
  await audit(req, user.id, "leads.import_search", "lead", undefined, { searchId, requested: placeIds.length, created: result.created, merged: result.merged });
  return result;
});
