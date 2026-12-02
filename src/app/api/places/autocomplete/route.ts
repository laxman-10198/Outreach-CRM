import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { autocompleteLocation } from "@/server/services/places.service";

const q = z.object({ q: z.string().trim().min(2).max(120), session: z.string().max(100).optional() });

export const GET = authed({ feature: "lead_search", rateLimit: { limit: 120, windowSec: 60 } }, async ({ req }) => {
  const { q: input, session } = parseQuery(req, q);
  return { suggestions: await autocompleteLocation(input, session) };
});
