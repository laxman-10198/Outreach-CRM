import type { NextRequest } from "next/server";
import { connectDB } from "@/server/lib/db";
import { hmacHex, safeEqual } from "@/server/lib/crypto";
import { User, WhatsappAccount } from "@/server/models";
import { companyCredentials } from "@/server/services/credential.service";
import { handleWhatsappInbound, handleWhatsappStatus } from "@/server/services/events.service";
import { sendAutoReply } from "@/server/services/auto-reply.service";
import { applyStatus, recordInbound } from "@/server/services/conversation.service";
import type { InboundWebhookMessage } from "@/server/lib/whatsapp-rules";

/**
 * One callback URL for every company: each company registers it in its own Meta app with its own
 * verify token and app secret (Keys & Credentials → WhatsApp webhook).
 */

/** Meta webhook verification handshake: any company's verify token. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  await connectDB();
  const token = p.get("hub.verify_token") ?? "";
  const ok = (await companyCredentials("whatsapp_webhook")).some((c) => c.values.verifyToken && safeEqual(token, c.values.verifyToken));
  if (ok && p.get("hub.mode") === "subscribe") return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  return new Response("Forbidden", { status: 403 });
}

type WebhookBody = {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        statuses?: Parameters<typeof handleWhatsappStatus>[0][];
        messages?: InboundWebhookMessage[];
      };
    }[];
  }[];
};

/**
 * Delivery/read/failed statuses and inbound replies. Signed with the app secret of the company whose Meta app sent it;
 * only events for that company's own numbers are applied, and only to that company's messages and leads.
 */
export async function POST(req: NextRequest) {
  await connectDB();
  const raw = await req.text();
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  const signer = (await companyCredentials("whatsapp_webhook")).find((c) => c.values.appSecret && safeEqual(sig, `sha256=${hmacHex(c.values.appSecret, raw)}`));
  if (!signer) return new Response("Invalid signature", { status: 401 });

  let body: WebhookBody;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (body.object !== "whatsapp_business_account") return Response.json({ ok: true });

  try {
    const members = await User.find({ company: signer.company }).distinct("_id");
    const owners = new Set(members.map(String));
    const accounts = await WhatsappAccount.find({ $or: [{ createdBy: { $in: members } }, ...(signer.company ? [{ company: signer.company }] : [])] })
      .select("_id phoneNumberId company createdBy")
      .lean();
    const byNumber = new Map(accounts.map((a) => [a.phoneNumberId, a]));
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const number = change.value?.metadata?.phone_number_id;
        const account = number ? byNumber.get(number) : undefined;
        if (!account) continue; // not one of this company's numbers
        const names = new Map((change.value?.contacts ?? []).map((c) => [c.wa_id ?? "", c.profile?.name]));
        // Each event is handled on its own so one bad event can't drop the rest of the batch.
        for (const s of change.value?.statuses ?? []) {
          await handleWhatsappStatus(s, owners).catch((e) => console.error("[webhook:whatsapp] status", e));
          await applyStatus(s).catch((e) => console.error("[webhook:whatsapp] chat status", e));
        }
        for (const m of change.value?.messages ?? []) {
          // Chat first: it creates the conversation; the lead timeline / opt-out handling follows.
          const fresh = await recordInbound(account, m, names.get(m.from) ?? undefined).catch((e) => (console.error("[webhook:whatsapp] chat", e), true));
          if (!fresh) continue;
          await handleWhatsappInbound(m, owners).catch((e) => console.error("[webhook:whatsapp] inbound", e));
          // Last, so a STOP / START in this message is already applied.
          await sendAutoReply(m.id).catch((e) => console.error("[webhook:whatsapp] auto-reply", e));
        }
      }
    }
  } catch (e) {
    // Log and still 200 — Meta retries non-2xx for days, and a poison event would block the stream.
    console.error("[webhook:whatsapp]", e);
  }
  return Response.json({ ok: true });
}
