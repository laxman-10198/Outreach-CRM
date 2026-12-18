import { authed } from "@/server/lib/api";
import { assertCanUseAccount } from "@/server/lib/accounts";
import { audit } from "@/server/lib/audit";
import { templateCompany } from "@/server/lib/scope";
import { Template, WhatsappAccount } from "@/server/models";
import { fetchMetaTemplates } from "@/server/services/whatsapp.service";
import { countWhatsappParams } from "@/server/services/template.service";

/** Pulls message templates (and their approval status) from Meta. */
export const POST = authed<{ id: string }>({ feature: ["templates", "whatsapp", "campaigns"], rateLimit: { limit: 6, windowSec: 60 } }, async ({ req, user, params }) => {
  await assertCanUseAccount(user, WhatsappAccount, params.id);
  const remote = await fetchMetaTemplates(params.id);
  const company = templateCompany(user); // synced into the company of whoever syncs (the platform for the Super Admin)
  let upserted = 0;
  for (const t of remote) {
    const name = `${t.name} (${t.language})`;
    const existing = await Template.findOne({ company, owner: null, channel: "WHATSAPP", name }).select("bodyParams").lean();
    const paramCount = countWhatsappParams(t.components);
    // Keep the admin's variable mapping; default new params to sensible fields.
    const defaults = ["{{business_name}}", "{{city}}", "{{category}}", "{{sender_name}}"];
    const bodyParams = existing?.bodyParams?.length === paramCount ? existing.bodyParams : Array.from({ length: paramCount }, (_, i) => defaults[i] ?? "");
    await Template.updateOne(
      { company, owner: null, channel: "WHATSAPP", name },
      {
        $set: { waName: t.name, waLanguage: t.language, waStatus: t.status, waCategory: t.category, waComponents: t.components, waAccount: params.id, category: t.category, bodyParams },
        $setOnInsert: { createdBy: user.id },
      },
      { upsert: true },
    );
    upserted++;
  }
  await audit(req, user.id, "whatsapp.templates_synced", "whatsappAccount", params.id, { count: upserted });
  return { synced: upserted, approved: remote.filter((t) => t.status === "APPROVED").length };
});
