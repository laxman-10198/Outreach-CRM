import { sendWhatsappSchema } from "@/lib/schemas";
import { assertCanUseAccount } from "@/server/lib/accounts";
import { authed, parseBody } from "@/server/lib/api";
import { badRequest, notFound } from "@/server/lib/errors";
import { canSee, templateFilter } from "@/server/lib/scope";
import { CampaignMessage, Contact, Lead, Template, WaConversation, WhatsappAccount } from "@/server/models";
import { enqueueMessage } from "@/server/queue/queues";
import { logActivity } from "@/server/services/activity.service";

export const POST = authed({ feature: "whatsapp", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user }) => {
  const b = await parseBody(req, sendWhatsappSchema);
  const lead = await Lead.findById(b.leadId).lean();
  if (!lead || !canSee(user, lead.owner)) throw notFound("Lead not found");
  if (lead.status === "DO_NOT_CONTACT") throw badRequest("This lead is marked do-not-contact");
  const contact = await Contact.findOne({ lead: lead._id, isPrimary: true }).lean();
  if (!(contact?.normalizedPhone ?? lead.phone)) throw badRequest("This lead has no phone number");
  if (contact?.whatsappOptOut) throw badRequest("This contact has opted out of WhatsApp");
  await assertCanUseAccount(user, WhatsappAccount, b.accountId);
  const account = await WhatsappAccount.findById(b.accountId).select("_id active").lean();
  if (!account?.active) throw badRequest("Pick an active WhatsApp number");
  // A lead's chat lives on one number: keep sending from it, so replies never split across numbers.
  const chat = await WaConversation.findOne({ lead: lead._id, status: "OPEN" }).sort({ lastMessageAt: -1 }).populate("whatsappAccount", "name displayPhone active").lean();
  const chatAccount = chat?.whatsappAccount as unknown as { _id: unknown; name: string; displayPhone?: string; active?: boolean } | null;
  if (chatAccount?.active && String(chatAccount._id) !== String(account._id)) {
    throw badRequest(`This lead already has a WhatsApp chat on ${chatAccount.displayPhone ?? chatAccount.name}. Send from that number (or reply in the WhatsApp Inbox).`);
  }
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
});
