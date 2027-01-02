import { WA_TEST_ONLY_TEMPLATES } from "@/lib/constants";
import { Campaign, CampaignMessage, Contact, EmailAccount, Lead, Template, User, WhatsappAccount } from "../models";
import { signToken } from "../lib/crypto";
import { env } from "../lib/env";
import { ProviderError } from "../lib/errors";
import { normalizeEmail, normalizePhone } from "../lib/normalize";
import { logActivity } from "./activity.service";
import { changeLeadStatus } from "./lead.service";
import { sendEmail } from "./email.service";
import { htmlToText, leadVars, render } from "./template.service";
import { renderTemplateBody, sendWhatsappTemplate, sendWhatsappText } from "./whatsapp.service";
import { mirrorSentCampaignMessage } from "./conversation.service";

export const MAX_ATTEMPTS = 3;
const WA_WINDOW_MS = 24 * 60 * 60 * 1000;

export type SendOutcome = "sent" | "skipped" | "failed" | "retry" | "noop";

export const unsubscribeUrl = (messageId: string) => `${env().APP_URL}/api/unsubscribe/${signToken(messageId, "unsub")}`;
const openPixelUrl = (messageId: string) => `${env().APP_URL}/api/track/open/${signToken(messageId, "open")}`;

async function finish(id: string, status: "SKIPPED" | "FAILED", error: string, extra: Record<string, unknown> = {}) {
  await CampaignMessage.updateOne(
    { _id: id },
    { $set: { status, error, ...(status === "FAILED" ? { failedAt: new Date() } : {}), ...extra }, $unset: { processingAt: 1 } },
  );
}

/**
 * Sends one queued message. Called by the worker for campaign ticks and direct sends.
 * Checks do-not-contact + opt-outs right before sending, so a lead that opted out
 * after a campaign was created is still never messaged.
 */
export async function processMessage(messageId: string): Promise<SendOutcome> {
  const msg = await CampaignMessage.findOneAndUpdate(
    { _id: messageId, status: { $in: ["PENDING", "PROCESSING"] } },
    { $set: { status: "PROCESSING", processingAt: new Date() }, $inc: { attempts: 1 } },
    { new: true },
  ).lean();
  if (!msg) return "noop";
  const id = String(msg._id);

  const lead = await Lead.findById(msg.lead).lean();
  if (!lead) {
    await finish(id, "SKIPPED", "Lead was deleted");
    return "skipped";
  }
  if (lead.status === "DO_NOT_CONTACT") {
    await finish(id, "SKIPPED", "Lead is marked do-not-contact");
    return "skipped";
  }
  const contact = msg.contact
    ? await Contact.findById(msg.contact).lean()
    : await Contact.findOne({ lead: lead._id, isPrimary: true }).lean();
  const template = msg.template ? await Template.findById(msg.template).lean() : null;
  const employeeName = lead.owner ? ((await User.findById(lead.owner).select("name").lean())?.name ?? null) : null;

  try {
    if (msg.channel === "EMAIL") {
      const to = normalizeEmail(contact?.email ?? lead.email);
      if (!to) {
        await finish(id, "SKIPPED", "No email address");
        return "skipped";
      }
      // Saved now, so a skipped or failed message still shows who it was for.
      await CampaignMessage.updateOne({ _id: id }, { $set: { to } });
      if (await Contact.exists({ normalizedEmail: to, emailOptOut: true })) {
        await finish(id, "SKIPPED", "Recipient unsubscribed from email");
        return "skipped";
      }
      const account = await EmailAccount.findById(msg.emailAccount).lean();
      if (!account) throw new ProviderError("Email account was removed", false);

      const unsub = unsubscribeUrl(id);
      const vars = leadVars({
        lead,
        contactName: contact?.name,
        sender: { name: account.displayName, email: account.email },
        employeeName,
        unsubscribeUrl: unsub,
      });
      const subject = render(msg.subject ?? template?.subject, vars);
      let html = render(msg.html ?? template?.html, vars, { html: true });
      if (!/unsubscribe/i.test(html)) {
        html += `<p style="margin-top:32px;font-size:12px;color:#6b7280">Don't want to hear from us? <a href="${unsub}">Unsubscribe</a>.</p>`;
      }
      const text = htmlToText(html);
      html += `<img src="${openPixelUrl(id)}" width="1" height="1" alt="" style="display:none" />`;

      const result = await sendEmail(String(account._id), {
        from: { name: account.displayName ?? undefined, email: account.email },
        to,
        replyTo: account.replyTo ?? undefined,
        subject,
        html,
        text,
        headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      });

      await CampaignMessage.updateOne(
        { _id: id },
        {
          $set: { status: "SENT", sentAt: new Date(), to, subject, providerMessageId: result.providerMessageId, threadId: result.threadId },
          $unset: { error: 1, processingAt: 1 },
        },
      );
      await afterSent(lead._id, msg, "EMAIL_SENT", `${subject} → ${to}`);
      return "sent";
    }

    // WHATSAPP
    const to = contact?.normalizedPhone ?? normalizePhone(contact?.phone ?? lead.phone);
    if (!to) {
      await finish(id, "SKIPPED", "No valid phone number");
      return "skipped";
    }
    await CampaignMessage.updateOne({ _id: id }, { $set: { to } });
    if (await Contact.exists({ normalizedPhone: to, whatsappOptOut: true })) {
      await finish(id, "SKIPPED", "Recipient opted out of WhatsApp");
      return "skipped";
    }
    const account = await WhatsappAccount.findById(msg.whatsappAccount).lean();
    if (!account) throw new ProviderError("WhatsApp account was removed", false);
    const vars = leadVars({ lead, contactName: contact?.name, sender: { name: account.name }, employeeName });

    let result: { providerMessageId: string };
    let preview: string;
    let chatText: string | undefined;
    if (template) {
      if (template.waStatus !== "APPROVED") throw new ProviderError(`Template "${template.name}" is not approved by Meta`, false);
      if (WA_TEST_ONLY_TEMPLATES.includes(template.waName ?? "")) {
        throw new ProviderError(
          "The hello_world template only works from Meta's test number. Create your own template in WhatsApp Manager, wait for approval, then click Sync templates and use it.",
          false,
        );
      }
      const params = (template.bodyParams ?? []).map((p) => render(p, vars));
      result = await sendWhatsappTemplate(String(account._id), to, { name: template.waName!, language: template.waLanguage!, bodyParams: params });
      preview = `Template: ${template.name}`;
      chatText = renderTemplateBody(template.waComponents, params) ?? preview;
    } else {
      // Business-initiated free text is only allowed within 24h of the customer's last message.
      const last = contact?.lastInboundWhatsAppAt?.getTime() ?? 0;
      if (Date.now() - last > WA_WINDOW_MS) {
        throw new ProviderError("Outside the 24-hour customer service window — send an approved template instead", false, "window");
      }
      result = await sendWhatsappText(String(account._id), to, msg.text ?? "");
      preview = (msg.text ?? "").slice(0, 140);
      chatText = msg.text ?? "";
    }
    await CampaignMessage.updateOne(
      { _id: id },
      { $set: { status: "SENT", sentAt: new Date(), to, providerMessageId: result.providerMessageId }, $unset: { error: 1, processingAt: 1 } },
    );
    await afterSent(lead._id, msg, "WHATSAPP_SENT", `${preview} → ${to}`);
    // Show it in the WhatsApp inbox, so the customer's reply lands in the same chat.
    await mirrorSentCampaignMessage({
      accountId: account._id,
      to,
      leadId: lead._id,
      contactId: contact?._id,
      providerMessageId: result.providerMessageId,
      campaignMessageId: msg._id,
      sentBy: msg.createdBy,
      type: template ? "template" : "text",
      text: chatText,
      template: template ? { name: template.waName!, language: template.waLanguage! } : undefined,
    });
    return "sent";
  } catch (e) {
    const err = e instanceof ProviderError ? e : new ProviderError((e as Error).message, true);
    if (err.retryable && msg.attempts < MAX_ATTEMPTS) {
      await CampaignMessage.updateOne({ _id: id }, { $set: { status: "PENDING", error: err.message }, $unset: { processingAt: 1 } });
      return "retry";
    }
    await finish(id, "FAILED", err.message);
    await logActivity({
      lead: lead._id,
      type: msg.channel === "EMAIL" ? "EMAIL_FAILED" : "WHATSAPP_FAILED",
      description: err.message,
      channel: msg.channel,
      campaign: msg.campaign ?? undefined,
      message: msg._id,
      user: msg.createdBy ?? undefined,
    });
    return "failed";
  }
}

async function afterSent(
  leadId: unknown,
  msg: { _id: unknown; channel: "EMAIL" | "WHATSAPP"; campaign?: unknown; createdBy?: unknown },
  type: "EMAIL_SENT" | "WHATSAPP_SENT",
  description: string,
) {
  const campaign = msg.campaign ? await Campaign.findById(msg.campaign).select("name").lean() : null;
  await Lead.updateOne({ _id: leadId }, { $set: { lastContactedAt: new Date() } });
  await logActivity({
    lead: leadId as string,
    type,
    description: campaign ? `${description} · Campaign "${campaign.name}"` : description,
    channel: msg.channel,
    campaign: msg.campaign as string | undefined,
    message: msg._id as string,
    user: msg.createdBy as string | undefined,
  });
  const lead = await Lead.findById(leadId).select("status").lean();
  if (lead?.status === "NEW") await changeLeadStatus(String(leadId), "CONTACTED", undefined, "First outreach sent");
}
