import { emailTemplateSchema, whatsappTemplateMappingSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { badRequest, conflict, notFound } from "@/server/lib/errors";
import { Campaign, Template } from "@/server/models";
import { countWhatsappParams } from "@/server/services/template.service";

export const PATCH = authed<{ id: string }>({ feature: "templates" }, async ({ req, params }) => {
  const t = await Template.findById(params.id);
  if (!t) throw notFound();
  if (t.channel === "EMAIL") {
    Object.assign(t, await parseBody(req, emailTemplateSchema));
  } else {
    // WhatsApp template content is owned by Meta; only the variable mapping is editable here.
    const { bodyParams } = await parseBody(req, whatsappTemplateMappingSchema);
    if (bodyParams.length !== countWhatsappParams(t.waComponents)) throw badRequest("Map every {{n}} placeholder in the template body");
    t.bodyParams = bodyParams;
  }
  await t.save();
  return { ok: true };
});

export const DELETE = authed<{ id: string }>({ feature: "templates" }, async ({ params }) => {
  if (await Campaign.exists({ template: params.id, status: { $in: ["RUNNING", "SCHEDULED", "PAUSED"] } })) {
    throw conflict("This template is used by an active campaign");
  }
  await Template.deleteOne({ _id: params.id });
  return { ok: true };
});
