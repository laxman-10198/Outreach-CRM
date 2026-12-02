import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { requireCredential } from "@/server/services/credential.service";
import { autocompleteLocation } from "@/server/services/places.service";

const q = z.object({ q: z.string().trim().min(2).max(120), session: z.string().max(100).optional() });

export const GET = authed({ feature: "lead_search", rateLimit: { limit: 120, windowSec: 60 } }, async ({ req, user }) => {
  const { q: input, session } = parseQuery(req, q);
  const { apiKey } = await requireCredential("google_places", user);
  return { suggestions: await autocompleteLocation(apiKey, input, session) };
});
