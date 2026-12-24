import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { manualMessageSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest, forbidden } from "@/server/lib/errors";
import { hasFeature } from "@/server/lib/auth";
import { assertCanUseAccount, assertCanUseWhatsappNumber } from "@/server/lib/accounts";
import { normalizeEmail, normalizePhone } from "@/server/lib/normalize";
import { templateFilter } from "@/server/lib/scope";
import { Contact, EmailAccount, Template, WhatsappAccount } from "@/server/models";
import { assertBillingOk } from "@/server/services/billing.service";
import { queueDirectEmail, queueDirectWhatsapp } from "@/server/services/direct-send.service";
import { upsertBusinessAsLead } from "@/server/services/lead.service";

/**
 * "New message": send to a phone number or email typed in by hand. The recipient is added as the sender's lead
 * (or matched to their existing one), then the message is queued like any other one-to-one send.
 */
export const POST = authed(
  { feature: ["email", "whatsapp"], notForSuperAdmin: "Messages are sent by each company from its own senders.", rateLimit: { limit: 30, windowSec: 60 } },
  async ({ req, user }) => {
    const b = await parseBody(req, manualMessageSchema);
    if (!hasFeature(user, b.channel === "EMAIL" ? "email" : "whatsapp")) {
      throw forbidden(`${b.channel === "EMAIL" ? "Email" : "WhatsApp"} isn't enabled for your account. Ask your Company Admin for access.`);
    }

    let input;
    if (b.channel === "EMAIL") {
      const email = normalizeEmail(b.to);
      if (!email) throw badRequest("Enter a valid email address");
      input = { name: b.name || email, email, emailSource: "manual" as const };
    } else {
      const region = (process.env.DEFAULT_PHONE_REGION || "").toUpperCase() as CountryCode;
      const phone = parsePhoneNumberFromString(b.to, region || undefined);
      if (!phone?.isValid()) throw badRequest("Enter a valid WhatsApp number with its country code, e.g. +91 98765 43210");
      input = { name: b.name || phone.number, phone: phone.number, internationalPhone: phone.number };
    }

    // Check everything that doesn't need the lead first, so a send that can't go out doesn't leave a new lead behind.
    const Account = b.channel === "EMAIL" ? EmailAccount : WhatsappAccount;
    if (b.channel === "EMAIL") await assertCanUseAccount(user, EmailAccount, b.accountId);
    else await assertCanUseWhatsappNumber(user, b.accountId);
    const account = await (Account as typeof EmailAccount).findById(b.accountId).select("active").lean();
    if (!account?.active) throw badRequest(b.channel === "EMAIL" ? "Pick an active sender account" : "Pick an active WhatsApp number");
    if (b.templateId) {
      const t = await Template.findOne({ _id: b.templateId, ...templateFilter(user) }).select("channel waStatus").lean();
      if (t?.channel !== b.channel) throw badRequest(`Pick ${b.channel === "EMAIL" ? "an email" : "a WhatsApp"} template`);
      if (b.channel === "WHATSAPP" && t.waStatus !== "APPROVED") throw badRequest("Pick an approved WhatsApp template");
    } else if (b.channel === "WHATSAPP") {
      const open = await Contact.exists({
        normalizedPhone: normalizePhone(input.phone),
        lastInboundWhatsAppAt: { $gt: new Date(Date.now() - 24 * 3600_000) },
      });
      if (!open) throw badRequest("Free-text messages are only allowed within 24 hours of the customer's last message. Use an approved template.");
    }

    await assertBillingOk(user);
    const { leadId, outcome } = await upsertBusinessAsLead(input, { userId: user.id, company: user.company, source: "MANUAL" });
    const common = { leadId: String(leadId), accountId: b.accountId, templateId: b.templateId, scheduledAt: b.scheduledAt };
    const r =
      b.channel === "EMAIL"
        ? await queueDirectEmail(user, { ...common, subject: b.subject || undefined, html: b.html || undefined })
        : await queueDirectWhatsapp(user, { ...common, text: b.text || undefined });
    await audit(req, user.id, "message.manual", "lead", String(leadId), { channel: b.channel, newLead: outcome !== "existing" });
    return { ...r, leadId: String(leadId), newLead: outcome !== "existing" };
  },
);
