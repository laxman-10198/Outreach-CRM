import { CampaignMessage, Contact, Lead } from "../models";
import { normalizePhone } from "../lib/normalize";
import { logActivity } from "./activity.service";

/** Handles provider callbacks (WhatsApp webhooks, email open pixel, unsubscribe, email webhooks). */

const WA_STATUS_ORDER = { sent: 1, delivered: 2, read: 3 } as const;

export async function handleWhatsappStatus(s: {
  id: string;
  status: "sent" | "delivered" | "read" | "failed" | string;
  timestamp?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}, owners?: Set<string>) {
  const msg = await CampaignMessage.findOne({ providerMessageId: s.id, channel: "WHATSAPP" }).lean();
  if (msg && owners && !owners.has(String(msg.owner ?? msg.createdBy))) return; // another company's message
  if (!msg) return;
  const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();

  if (s.status === "failed") {
    const reason = s.errors?.[0]?.error_data?.details ?? s.errors?.[0]?.message ?? s.errors?.[0]?.title ?? "Delivery failed";
    await CampaignMessage.updateOne({ _id: msg._id }, { $set: { status: "FAILED", failedAt: at, error: reason } });
    await logActivity({ lead: msg.lead, type: "WHATSAPP_FAILED", description: reason, channel: "WHATSAPP", campaign: msg.campaign ?? undefined, message: msg._id });
    return;
  }

  const rank = WA_STATUS_ORDER[s.status as keyof typeof WA_STATUS_ORDER];
  if (!rank) return;
  const current = msg.readAt ? 3 : msg.deliveredAt ? 2 : msg.sentAt ? 1 : 0;
  const set: Record<string, unknown> = {};
  if (s.status === "delivered" && !msg.deliveredAt) set.deliveredAt = at;
  if (s.status === "read") {
    if (!msg.readAt) set.readAt = at;
    if (!msg.deliveredAt) set.deliveredAt = at; // read implies delivered
  }
  if (rank > current) set.status = s.status === "read" ? "READ" : s.status === "delivered" ? "DELIVERED" : "SENT";
  if (!Object.keys(set).length) return;
  await CampaignMessage.updateOne({ _id: msg._id }, { $set: set });
  if (set.deliveredAt && s.status === "delivered") {
    await logActivity({ lead: msg.lead, type: "WHATSAPP_DELIVERED", channel: "WHATSAPP", campaign: msg.campaign ?? undefined, message: msg._id });
  }
  if (set.readAt) {
    await logActivity({ lead: msg.lead, type: "WHATSAPP_READ", channel: "WHATSAPP", campaign: msg.campaign ?? undefined, message: msg._id });
  }
}

const STOP_WORDS = /^\s*(stop|unsubscribe|opt[\s-]?out|cancel|no more)\s*$/i;
/** Re-subscribing after an opt-out (the customer asks to hear from you again). */
const START_WORDS = /^\s*(start|subscribe|opt[\s-]?in|unstop)\s*$/i;

/** `owners`: only leads owned by these users (the company whose number received the reply). */
export async function handleWhatsappInbound(
  m: { from: string; id: string; timestamp?: string; type: string; text?: { body?: string }; button?: { text?: string } },
  owners?: Set<string>,
) {
  const phone = normalizePhone(`+${m.from}`);
  if (!phone) return;
  const at = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
  const body = m.text?.body ?? m.button?.text ?? `[${m.type}]`;

  let contacts = await Contact.find({ normalizedPhone: phone }).lean();
  if (owners && contacts.length) {
    const theirs = new Set(
      (await Lead.find({ _id: { $in: contacts.map((c) => c.lead) } }).select("owner").lean())
        .filter((l) => owners.has(String(l.owner)))
        .map((l) => String(l._id)),
    );
    contacts = contacts.filter((c) => theirs.has(String(c.lead)));
  }
  if (!contacts.length) return; // a number we never contacted / not in this company's CRM
  await Contact.updateMany({ _id: { $in: contacts.map((c) => c._id) } }, { $set: { lastInboundWhatsAppAt: at } });

  // Several users may have the same business as a lead. Log the reply only on the leads we actually messaged
  // (falling back to all of them if none were); opt-outs always apply to every copy.
  const lastByContact = await Promise.all(
    contacts.map((c) => CampaignMessage.findOne({ lead: c.lead, channel: "WHATSAPP", sentAt: { $ne: null } }).sort({ sentAt: -1 }).lean()),
  );
  const anyMessaged = lastByContact.some(Boolean);
  for (const [i, c] of contacts.entries()) {
    const last = lastByContact[i];
    if (STOP_WORDS.test(body)) {
      await Contact.updateOne({ _id: c._id }, { $set: { whatsappOptOut: true, optOutAt: at } });
    } else if (START_WORDS.test(body) && c.whatsappOptOut) {
      await Contact.updateOne({ _id: c._id }, { $set: { whatsappOptOut: false, whatsappOptInAt: at, whatsappOptInSource: "KEYWORD" }, $unset: { optOutAt: 1 } });
      await logActivity({ lead: c.lead, type: "LEAD_UPDATED", title: "Opted back in to WhatsApp", description: `Replied "${body.trim()}"`, channel: "WHATSAPP" });
    }
    if (anyMessaged && !last) continue;
    if (last && !last.repliedAt) await CampaignMessage.updateOne({ _id: last._id }, { $set: { repliedAt: at } });
    await logActivity({
      lead: c.lead,
      type: "CUSTOMER_REPLIED",
      title: "Customer replied on WhatsApp",
      description: body.slice(0, 1000),
      channel: "WHATSAPP",
      campaign: last?.campaign ?? undefined,
      message: last?._id,
      meta: { waMessageId: m.id },
    });
    if (STOP_WORDS.test(body)) {
      await logActivity({ lead: c.lead, type: "OPTED_OUT", title: "Opted out of WhatsApp", description: `Replied "${body.trim()}"`, channel: "WHATSAPP" });
    }
  }
}

export async function handleEmailOpen(messageId: string) {
  const msg = await CampaignMessage.findOneAndUpdate(
    { _id: messageId, channel: "EMAIL", openedAt: null },
    { $set: { openedAt: new Date() } },
  ).lean();
  if (msg) await logActivity({ lead: msg.lead, type: "EMAIL_OPENED", channel: "EMAIL", campaign: msg.campaign ?? undefined, message: msg._id });
}

export async function handleUnsubscribe(messageId: string) {
  const msg = await CampaignMessage.findById(messageId).lean();
  if (!msg) return false;
  const contact = msg.contact ? await Contact.findById(msg.contact).lean() : await Contact.findOne({ lead: msg.lead, isPrimary: true }).lean();
  const email = msg.to ?? contact?.normalizedEmail;
  if (email) await Contact.updateMany({ normalizedEmail: email.toLowerCase() }, { $set: { emailOptOut: true, optOutAt: new Date() } });
  else if (contact) await Contact.updateOne({ _id: contact._id }, { $set: { emailOptOut: true, optOutAt: new Date() } });
  await logActivity({ lead: msg.lead, type: "OPTED_OUT", title: "Unsubscribed from email", description: email ?? undefined, channel: "EMAIL" });
  return true;
}

/** Normalised delivery events relayed from an email provider (SES/SendGrid/Mailgun…). */
export async function handleEmailEvent(
  e: { providerMessageId: string; event: "delivered" | "bounced" | "complained" | "opened" | "replied"; reason?: string },
  owners?: Set<string>,
) {
  const msg = await CampaignMessage.findOne({ providerMessageId: e.providerMessageId, channel: "EMAIL" }).lean();
  if (!msg) return false;
  if (owners && !owners.has(String(msg.owner ?? msg.createdBy))) return false; // another company's message
  const now = new Date();
  const base = { lead: msg.lead, channel: "EMAIL" as const, campaign: msg.campaign ?? undefined, message: msg._id };
  switch (e.event) {
    case "delivered":
      if (!msg.deliveredAt) {
        await CampaignMessage.updateOne({ _id: msg._id }, { $set: { deliveredAt: now, status: "DELIVERED" } });
        await logActivity({ ...base, type: "EMAIL_DELIVERED" });
      }
      break;
    case "bounced":
      await CampaignMessage.updateOne({ _id: msg._id }, { $set: { status: "FAILED", failedAt: now, error: e.reason ?? "Bounced" } });
      await logActivity({ ...base, type: "EMAIL_BOUNCED", description: e.reason });
      break;
    case "complained":
      await handleUnsubscribe(String(msg._id));
      await Lead.updateOne({ _id: msg.lead }, { $set: { status: "DO_NOT_CONTACT" } });
      break;
    case "opened":
      await handleEmailOpen(String(msg._id));
      break;
    case "replied":
      if (!msg.repliedAt) {
        await CampaignMessage.updateOne({ _id: msg._id }, { $set: { repliedAt: now } });
        await logActivity({ ...base, type: "CUSTOMER_REPLIED", title: "Customer replied by email" });
      }
      break;
  }
  return true;
}
