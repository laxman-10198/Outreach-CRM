import { sendEmailSchema } from "@/lib/schemas";
import { assertCanUseAccount } from "@/server/lib/accounts";
import { authed, parseBody } from "@/server/lib/api";
import { badRequest, notFound } from "@/server/lib/errors";
import { canSee, templateFilter } from "@/server/lib/scope";
import { CampaignMessage, Contact, EmailAccount, Lead, Template } from "@/server/models";
import { enqueueMessage } from "@/server/queue/queues";
import { logActivity } from "@/server/services/activity.service";
import { assertBillingOk } from "@/server/services/billing.service";

/** One-to-one email (now or scheduled). Goes through the queue so retries, quotas and opt-out checks apply. */
export const POST = authed({ feature: "email", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user }) => {
  const b = await parseBody(req, sendEmailSchema);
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
    html: b.html || undefined,
    scheduledAt: delay > 0 ? b.scheduledAt : undefined,
    createdBy: user.id,
    owner: lead.owner,
  });
  await enqueueMessage(String(msg._id), delay);
  if (delay > 0) {
    await logActivity({ lead: lead._id, type: "EMAIL_SCHEDULED", description: `For ${b.scheduledAt!.toUTCString()}`, channel: "EMAIL", message: msg._id, user: user.id });
  }
  return { id: String(msg._id), scheduled: delay > 0 };
});
