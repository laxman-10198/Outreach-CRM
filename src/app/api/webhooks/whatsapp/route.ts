import type { NextRequest } from "next/server";
import { connectDB } from "@/server/lib/db";
import { hmacHex, safeEqual } from "@/server/lib/crypto";
import { resolveCredential } from "@/server/services/credential.service";
import { handleWhatsappInbound, handleWhatsappStatus } from "@/server/services/events.service";

/** Meta webhook verification handshake. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  await connectDB();
  const expected = (await resolveCredential("whatsapp_webhook"))?.values.verifyToken;
  if (expected && p.get("hub.mode") === "subscribe" && safeEqual(p.get("hub.verify_token") ?? "", expected)) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

type WebhookBody = {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        statuses?: Parameters<typeof handleWhatsappStatus>[0][];
        messages?: Parameters<typeof handleWhatsappInbound>[0][];
      };
    }[];
  }[];
};

/** Delivery/read/failed statuses and inbound replies. Signature-verified with the app secret. */
export async function POST(req: NextRequest) {
  await connectDB();
  const secret = (await resolveCredential("whatsapp_webhook"))?.values.appSecret;
  const raw = await req.text();
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  if (!secret || !safeEqual(sig, `sha256=${hmacHex(secret, raw)}`)) {
    return new Response("Invalid signature", { status: 401 });
  }
  let body: WebhookBody;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (body.object !== "whatsapp_business_account") return Response.json({ ok: true });

  await connectDB();
  try {
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const s of change.value?.statuses ?? []) await handleWhatsappStatus(s);
        for (const m of change.value?.messages ?? []) await handleWhatsappInbound(m);
      }
    }
  } catch (e) {
    // Log and still 200 — Meta retries non-2xx for days, and a poison event would block the stream.
    console.error("[webhook:whatsapp]", e);
  }
  return Response.json({ ok: true });
}
