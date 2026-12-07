import type { NextRequest } from "next/server";
import { z } from "zod";
import { User } from "@/server/models";
import { companyCredentials } from "@/server/services/credential.service";
import { connectDB } from "@/server/lib/db";
import { hmacHex, safeEqual } from "@/server/lib/crypto";
import { handleEmailEvent } from "@/server/services/events.service";

/**
 * Normalised email events (delivered / bounced / complained / opened / replied).
 * Point your provider's webhook (SES via SNS, SendGrid, Mailgun, Postmark) at a small relay
 * that maps its payload to this shape and signs the raw body:
 *   X-Signature: sha256=<hex HMAC-SHA256(body, signing secret)>
 * Each company uses its own signing secret (Keys & Credentials → Email events webhook); events only
 * update that company's messages.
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
  const raw = await req.text();
  const sig = req.headers.get("x-signature") ?? "";
  const signer = (await companyCredentials("email_webhook")).find((c) => c.values.secret && safeEqual(sig, `sha256=${hmacHex(c.values.secret, raw)}`));
  if (!signer) return new Response("Invalid signature", { status: 401 });
  let json: unknown;
  try {
    json = JSON.parse(raw || "{}");
  } catch {
    return Response.json({ error: "Invalid payload" }, { status: 422 });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Invalid payload" }, { status: 422 });
  const owners = new Set((await User.find({ company: signer.company }).distinct("_id")).map(String));
  let matched = 0;
  for (const e of parsed.data.events) if (await handleEmailEvent(e, owners)) matched++;
  return Response.json({ ok: true, matched });
}
