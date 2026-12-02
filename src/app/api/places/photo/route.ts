import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { requireCredential } from "@/server/services/credential.service";
import { photoUrl } from "@/server/services/places.service";

const q = z.object({ name: z.string().min(1).max(500), w: z.coerce.number().int().min(50).max(1200).default(400) });

/** Redirects to Google's short-lived photo URL so the API key never reaches the browser. */
export const GET = authed({}, async ({ req, user }) => {
  const { name, w } = parseQuery(req, q);
  const { apiKey } = await requireCredential("google_places", user);
  const url = await photoUrl(apiKey, name, w);
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=3600" } });
});
