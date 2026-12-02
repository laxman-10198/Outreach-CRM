import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { requireCredential } from "@/server/services/credential.service";
import { placeLocation } from "@/server/services/places.service";

const q = z.object({ placeId: z.string().min(1).max(300), session: z.string().max(100).optional() });

export const GET = authed({ feature: "lead_search", rateLimit: { limit: 60, windowSec: 60 } }, async ({ req, user }) => {
  const { placeId, session } = parseQuery(req, q);
  const { apiKey } = await requireCredential("google_places", user);
  return await placeLocation(apiKey, placeId, session);
});
