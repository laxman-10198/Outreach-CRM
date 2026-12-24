import type { z } from "zod";
import type { sendEmailSchema, sendWhatsappSchema } from "@/lib/schemas";
import { sanitizeEmailHtml } from "@/lib/sanitize-email-html";
import { assertCanUseAccount, assertCanUseWhatsappNumber } from "../lib/accounts";
import { isAdmin, type SessionUser } from "../lib/auth";
import { badRequest, notFound } from "../lib/errors";
import { canSee, templateFilter } from "../lib/scope";
import { CampaignMessage, Contact, EmailAccount, Lead, Template, WaConversation, WhatsappAccount } from "../models";
import { enqueueMessage } from "../queue/queues";
import { logActivity } from "./activity.service";
import { assertBillingOk } from "./billing.service";

/**
 * One-to-one sends (from a lead's page, or typed in by hand). They go through the queue, so retries, daily caps
 * and opt-out / do-not-contact checks apply exactly as for campaigns.
 */

export async function queueDirectWhatsapp(user: SessionUser, b: z.infer<typeof sendWhatsappSchema>) {
  const lead = await Lead.findById(b.leadId).lean();
  if (!lead || !canSee(user, lead.owner)) throw notFound("Lead not found");
  if (lead.status === "DO_NOT_CONTACT") throw badRequest("This lead is marked do-not-contact");
  const contact = await Contact.findOne({ lead: lead._id, isPrimary: true }).lean();
  if (!(contact?.normalizedPhone ?? lead.phone)) throw badRequest("This lead has no phone number");
  if (contact?.whatsappOptOut) throw badRequest("This contact has opted out of WhatsApp");
  // A lead's chat lives on one number: keep sending from it, so replies never split across numbers.
  // Whoever handles that chat keeps using its number, even after being moved to another number.
  const chat = await WaConversation.findOne({ lead: lead._id, status: "OPEN" }).sort({ lastMessageAt: -1 }).populate("whatsappAccount", "name displayPhone active").lean();
  const chatAccount = chat?.whatsappAccount as unknown as { _id: unknown; name: string; displayPhone?: string; active?: boolean } | null;
  let accountId = b.accountId;
  if (chatAccount?.active && String(chatAccount._id) !== b.accountId) {
    const handlesChat = isAdmin(user) || String(chat!.assignedUser ?? "") === user.id;
    if (!handlesChat) throw badRequest(`This lead already has a WhatsApp chat on ${chatAccount.displayPhone ?? chatAccount.name}. Ask an admin to reassign it to you.`);
    accountId = String(chatAccount._id);
  } else {
    await assertCanUseWhatsappNumber(user, b.accountId);
  }
  const account = await WhatsappAccount.findById(accountId).select("_id active").lean();
  if (!account?.active) throw badRequest("Pick an active WhatsApp number");
  if (b.templateId) {
    const t = await Template.findOne({ _id: b.templateId, ...templateFilter(user) }).select("channel waStatus").lean();
    if (t?.channel !== "WHATSAPP" || t.waStatus !== "APPROVED") throw badRequest("Pick an approved WhatsApp template");
  } else {
    const windowOpen = contact?.lastInboundWhatsAppAt && Date.now() - contact.lastInboundWhatsAppAt.getTime() < 24 * 3600_000;
    if (!windowOpen) throw badRequest("Free-text messages are only allowed within 24 hours of the customer's last message. Use an approved template.");
  }

  const delay = b.scheduledAt ? b.scheduledAt.getTime() - Date.now() : 0;
  const msg = await CampaignMessage.create({
    kind: "DIRECT",
    channel: "WHATSAPP",
    lead: lead._id,
    contact: contact?._id,
    whatsappAccount: account._id,
    template: b.templateId,
    text: b.text || undefined,
    scheduledAt: delay > 0 ? b.scheduledAt : undefined,
    createdBy: user.id,
    owner: lead.owner,
  });
  await enqueueMessage(String(msg._id), delay);
  if (delay > 0) {
    await logActivity({ lead: lead._id, type: "WHATSAPP_SCHEDULED", description: `For ${b.scheduledAt!.toUTCString()}`, channel: "WHATSAPP", message: msg._id, user: user.id });
  }
  return { id: String(msg._id), scheduled: delay > 0 };
}

export async function queueDirectEmail(user: SessionUser, b: z.infer<typeof sendEmailSchema>) {
  await assertBillingOk(user);
  const lead = await Lead.findById(b.leadId).lean();
  if (!lead || !canSee(user, lead.owner)) throw notFound("Lead not found");
  if (lead.status === "DO_NOT_CONTACT") throw badRequest("This lead is marked do-not-contact");
  const contact = await Contact.findOne({ lead: lead._id, isPrimary: true }).lean();
  if (!(contact?.email ?? lead.email)) throw badRequest("This lead has no email address");
  if (contact?.emailOptOut) throw badRequest("This contact has unsubscribed from email");
  await assertCanUseAccount(user, EmailAccount, b.accountId);
  const account = await EmailAccount.findById(b.accountId).select("_id active").lean();
  if (!account?.active) throw badRequest("Pick an active sender account");
  if (b.templateId) {
    const t = await Template.findOne({ _id: b.templateId, ...templateFilter(user) }).select("channel").lean();
    if (t?.channel !== "EMAIL") throw badRequest("Pick an email template");
  }

  const delay = b.scheduledAt ? b.scheduledAt.getTime() - Date.now() : 0;
  const msg = await CampaignMessage.create({
    kind: "DIRECT",
    channel: "EMAIL",
    lead: lead._id,
    contact: contact?._id,
    emailAccount: account._id,
    template: b.templateId,
    // A custom subject/body overrides the template.
    subject: b.subject || undefined,
    html: b.html ? sanitizeEmailHtml(b.html) : undefined,
    scheduledAt: delay > 0 ? b.scheduledAt : undefined,
    createdBy: user.id,
    owner: lead.owner,
  });
  await enqueueMessage(String(msg._id), delay);
  if (delay > 0) {
    await logActivity({ lead: lead._id, type: "EMAIL_SCHEDULED", description: `For ${b.scheduledAt!.toUTCString()}`, channel: "EMAIL", message: msg._id, user: user.id });
  }
  return { id: String(msg._id), scheduled: delay > 0 };
}
