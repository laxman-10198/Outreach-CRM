import type { NextRequest } from "next/server";
import { connectDB } from "@/server/lib/db";
import { hmacHex, safeEqual } from "@/server/lib/crypto";
import { User, WhatsappAccount } from "@/server/models";
import { resolveCredential } from "@/server/services/credential.service";
import { handleWhatsappInbound, handleWhatsappStatus } from "@/server/services/events.service";
import { sendAutoReply } from "@/server/services/auto-reply.service";
import { applyStatus, recordInbound } from "@/server/services/conversation.service";
import type { InboundWebhookMessage } from "@/server/lib/whatsapp-rules";

/**
 * One callback URL and one Meta app for the whole platform: the Super Admin sets its app secret and
 * verify token (Keys & Credentials → WhatsApp webhook). Events are routed to a company by phone_number_id.
 */

async function webhookKeys() {
  return (await resolveCredential("whatsapp_webhook"))?.values ?? null;
}

/** Meta webhook verification handshake: the platform verify token. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  await connectDB();
  const token = p.get("hub.verify_token") ?? "";
  const expected = (await webhookKeys())?.verifyToken;
  const ok = Boolean(expected && token && safeEqual(token, expected));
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
 * Delivery/read/failed statuses and inbound replies, signed with the platform app secret.
 * Each event is applied only for the number's own company: its messages and its leads.
 */
export async function POST(req: NextRequest) {
  await connectDB();
  const raw = await req.text();
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  const secret = (await webhookKeys())?.appSecret;
  if (!secret || !safeEqual(sig, `sha256=${hmacHex(secret, raw)}`)) return new Response("Invalid signature", { status: 401 });

  let body: WebhookBody;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (body.object !== "whatsapp_business_account") return Response.json({ ok: true });

  try {
    const numbers = [...new Set((body.entry ?? []).flatMap((e) => (e.changes ?? []).map((c) => c.value?.metadata?.phone_number_id ?? "")).filter(Boolean))];
    const accounts = await WhatsappAccount.find({ phoneNumberId: { $in: numbers } })
      .select("_id phoneNumberId company createdBy")
      .lean();
    const byNumber = new Map(accounts.map((a) => [a.phoneNumberId, a]));
    // The users of a number's company: its messages and leads are the only ones an event may touch.
    const ownersOf = new Map<string, Set<string>>();
    const companyOwners = async (a: (typeof accounts)[number]) => {
      const key = String(a.company ?? a.createdBy);
      if (!ownersOf.has(key)) {
        const ids = a.company ? await User.find({ company: a.company }).distinct("_id") : [a.createdBy];
        ownersOf.set(key, new Set(ids.map(String)));
      }
      return ownersOf.get(key)!;
    };
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const number = change.value?.metadata?.phone_number_id;
        const account = number ? byNumber.get(number) : undefined;
        if (!account) continue; // not a number in the CRM
        const owners = await companyOwners(account);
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
