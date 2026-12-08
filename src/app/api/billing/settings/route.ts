import { billingSettingsSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { billingSettings, updateBillingSettings } from "@/server/services/billing.service";

/** Super Admin: prices per action, GST and the details printed on every invoice. */
export const GET = authed({ role: "SUPER_ADMIN" }, async () => billingSettings());

export const PUT = authed({ role: "SUPER_ADMIN" }, async ({ req, user }) => {
  const b = await parseBody(req, billingSettingsSchema);
  const s = await updateBillingSettings(b);
  await audit(req, user.id, "billing.settings", "billingSettings", String(s._id), { prices: b.prices, gstPercent: b.gstPercent });
  return s;
});
