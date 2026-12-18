import { emailTemplateSchema, templateShareSchema, whatsappTemplateMappingSchema } from "@/lib/schemas";
import { sanitizeEmailHtml } from "@/lib/sanitize-email-html";
import { isAdmin } from "@/server/lib/auth";
import { forbidden } from "@/server/lib/errors";
import { authed } from "@/server/lib/api";
import { badRequest, conflict, notFound } from "@/server/lib/errors";
import { Campaign, Template } from "@/server/models";
import { canEditTemplate } from "@/server/lib/scope";
import { countWhatsappParams } from "@/server/services/template.service";

export const PATCH = authed<{ id: string }>({ feature: "templates" }, async ({ req, user, params }) => {
  const t = await Template.findById(params.id);
  if (!t || !canEditTemplate(user, t)) throw notFound();
  const raw = await req.json().catch(() => null);
  if (raw && typeof raw === "object" && "shared" in raw) {
    // Admins share an employee's personal template with the whole team, or make a team template personal again.
    if (!isAdmin(user)) throw forbidden("Only your Company Admin can share templates with the team");
    const { shared } = templateShareSchema.parse(raw);
    if (shared) t.owner = null;
    else {
      if (!t.createdBy) throw badRequest("This template has no author to give it back to");
      t.owner = t.createdBy;
    }
    try {
      await t.save();
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw conflict("There's already a template with this name there. Rename it first.");
      throw e;
    }
    return { ok: true };
  }
  if (t.channel === "EMAIL") {
    const b = emailTemplateSchema.parse(raw);
    Object.assign(t, { ...b, html: sanitizeEmailHtml(b.html) });
  } else {
    // WhatsApp template content is owned by Meta; only the variable mapping is editable here.
    const { bodyParams } = whatsappTemplateMappingSchema.parse(raw);
    if (bodyParams.length !== countWhatsappParams(t.waComponents)) throw badRequest("Map every {{n}} placeholder in the template body");
    t.bodyParams = bodyParams;
  }
  await t.save();
  return { ok: true };
});

export const DELETE = authed<{ id: string }>({ feature: "templates" }, async ({ user, params }) => {
  const t = await Template.findById(params.id).select("company owner").lean();
  if (!t || !canEditTemplate(user, t)) throw notFound();
  if (await Campaign.exists({ template: params.id, status: { $in: ["RUNNING", "SCHEDULED", "PAUSED"] } })) {
    throw conflict("This template is used by an active campaign");
  }
  await Template.deleteOne({ _id: params.id });
  return { ok: true };
});
