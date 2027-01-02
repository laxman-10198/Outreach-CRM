import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { z } from "zod";
import { authed, parseBody } from "@/server/lib/api";
import { badRequest } from "@/server/lib/errors";
import { normalizeEmail } from "@/server/lib/normalize";
import { assertBillingOk } from "@/server/services/billing.service";
import { upsertBusinessAsLead } from "@/server/services/lead.service";

const schema = z.object({
  channel: z.enum(["EMAIL", "WHATSAPP"]),
  /** Country for WhatsApp numbers typed without a +code (ISO, e.g. IN). */
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  entries: z.array(z.string().trim().min(1).max(200)).min(1, "Add at least one recipient").max(500, "Add at most 500 recipients at a time"),
});

/**
 * Campaign recipients typed in by hand. Each email address or WhatsApp number becomes a lead (or matches an
 * existing one), so opt-outs, do-not-contact and the lead timeline still apply when the campaign sends.
 */
export const POST = authed({ feature: "campaigns", rateLimit: { limit: 20, windowSec: 60 } }, async ({ req, user }) => {
  const { channel, entries, country } = await parseBody(req, schema);
  const region = (country || process.env.DEFAULT_PHONE_REGION || "").toUpperCase() as CountryCode;

  const valid = new Map<string, string>(); // normalised value -> as typed
  const invalid: string[] = [];
  for (const raw of entries) {
    if (channel === "EMAIL") {
      const email = normalizeEmail(raw);
      if (email) valid.set(email, raw);
      else invalid.push(raw);
    } else {
      const phone = parsePhoneNumberFromString(raw, region || undefined);
      if (phone?.isValid()) valid.set(phone.number, raw);
      else invalid.push(raw);
    }
  }
  if (invalid.length) {
    const what = channel === "EMAIL" ? (invalid.length === 1 ? "email address" : "email addresses") : invalid.length === 1 ? "WhatsApp number" : "WhatsApp numbers";
    throw badRequest(
      `${invalid.length} ${what}${invalid.length === 1 ? " isn't" : " aren't"} valid: ${invalid.slice(0, 5).join(", ")}${invalid.length > 5 ? "…" : ""}` +
        (channel === "WHATSAPP" ? " (check the default country, or include the country code, e.g. +91…)" : ""),
    );
  }

  await assertBillingOk(user);
  const leadIds: string[] = [];
  let created = 0;
  for (const value of valid.keys()) {
    const r = await upsertBusinessAsLead(
      channel === "EMAIL" ? { name: value, email: value, emailSource: "manual" } : { name: value, phone: value, internationalPhone: value },
      { userId: user.id, company: user.company, source: "MANUAL" },
    );
    leadIds.push(String(r.leadId));
    if (r.outcome !== "existing") created++;
  }
  return { leadIds, created, existing: leadIds.length - created };
});
