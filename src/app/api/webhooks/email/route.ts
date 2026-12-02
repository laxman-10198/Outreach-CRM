import type { NextRequest } from "next/server";
import { z } from "zod";
import { resolveCredential } from "@/server/services/credential.service";
import { connectDB } from "@/server/lib/db";
import { hmacHex, safeEqual } from "@/server/lib/crypto";
import { handleEmailEvent } from "@/server/services/events.service";

/**
 * Normalised email events (delivered / bounced / complained / opened / replied).
 * Point your provider's webhook (SES via SNS, SendGrid, Mailgun, Postmark) at a small relay
 * that maps its payload to this shape and signs the raw body:
 *   X-Signature: sha256=<hex HMAC-SHA256(body, EMAIL_WEBHOOK_SECRET)>
 */
const schema = z.object({
  events: z
    .array(
      z.object({
        providerMessageId: z.string().min(1).max(500),
        event: z.enum(["delivered", "bounced", "complained", "opened", "replied"]),
        reason: z.string().max(1000).optional(),
      }),
    )
    .max(500),
});

export async function POST(req: NextRequest) {
  await connectDB();
  const secret = (await resolveCredential("email_webhook"))?.values.secret;
  const raw = await req.text();
  if (!secret || !safeEqual(req.headers.get("x-signature") ?? "", `sha256=${hmacHex(secret, raw)}`)) {
    return new Response("Invalid signature", { status: 401 });
  }
  const parsed = schema.safeParse(JSON.parse(raw || "{}"));
  if (!parsed.success) return Response.json({ error: "Invalid payload" }, { status: 422 });
  let matched = 0;
  for (const e of parsed.data.events) if (await handleEmailEvent(e)) matched++;
  return Response.json({ ok: true, matched });
}
