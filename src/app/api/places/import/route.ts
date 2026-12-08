import { importPlacesSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { env } from "@/server/lib/env";
import { enqueueEnrichment } from "@/server/queue/queues";
import { assertBillingOk, overdueInvoice } from "@/server/services/billing.service";
import { importPlaces } from "@/server/services/lead.service";
import { getCachedResults } from "@/server/services/places.service";

/** "Add Selected Leads to CRM" — uses the server-cached search results, never client-supplied business data. */
export const POST = authed({ feature: "lead_search", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user }) => {
  const { searchId, placeIds } = await parseBody(req, importPlacesSchema);
  await assertBillingOk(user);
  const places = await getCachedResults(searchId, [...new Set(placeIds)]);
  const result = await importPlaces(places, user.id, user.company);
  // Finding emails is billed per email found, so it's skipped while the company has an overdue bill.
  if (env().ENABLE_EMAIL_ENRICHMENT && !(await overdueInvoice(user.company))) {
    await enqueueEnrichment(result.needsEnrichment, { company: user.company, userId: user.id }).catch((e) => console.warn("[enrich] enqueue failed", e.message));
  }
  await audit(req, user.id, "leads.import_search", "lead", undefined, { searchId, requested: placeIds.length, created: result.created, merged: result.merged });
  return result;
});
