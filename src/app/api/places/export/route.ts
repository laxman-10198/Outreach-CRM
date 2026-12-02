import { searchExportSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { fileResponse, toCsv, toXlsx, type ExportRow } from "@/server/services/export.service";
import { getCachedResults } from "@/server/services/places.service";

export const POST = authed({ feature: "lead_search", rateLimit: { limit: 20, windowSec: 60 } }, async ({ req }) => {
  const { searchId, placeIds, format } = await parseBody(req, searchExportSchema);
  const places = await getCachedResults(searchId, placeIds);
  const rows: ExportRow[] = places.map((p) => ({
    name: p.name,
    category: p.category,
    address: p.address,
    city: p.city,
    state: p.state,
    country: p.country,
    phone: p.internationalPhone ?? p.phone,
    email: p.email,
    website: p.website,
    googlePlaceId: p.placeId,
    googleMapsUrl: p.googleMapsUrl,
    rating: p.rating,
    reviewCount: p.reviewCount,
    status: p.existingLeadId ? "IN CRM" : "NOT IN CRM",
  }));
  const buf = format === "csv" ? toCsv(rows) : await toXlsx(rows, "Search Results");
  return fileResponse(buf, format, "lead-search");
});
