import { z } from "zod";
import { CHANNELS } from "@/lib/constants";
import { emailTemplateSchema } from "@/lib/schemas";
import { authed, parseBody, parseQuery } from "@/server/lib/api";
import { conflict } from "@/server/lib/errors";
import { canEditTemplate, templateCompany, templateFilter } from "@/server/lib/scope";
import { Template } from "@/server/models";
import { whatsappBodyText } from "@/server/services/template.service";

const q = z.object({ channel: z.enum(CHANNELS).optional(), approvedOnly: z.stringbool().optional() });

export const GET = authed({}, async ({ req, user }) => {
  const { channel, approvedOnly } = parseQuery(req, q);
  const filter: Record<string, unknown> = { ...templateFilter(user) };
  if (channel) filter.channel = channel;
  if (approvedOnly) filter.$or = [{ channel: "EMAIL" }, { waStatus: "APPROVED" }];
  const items = await Template.find(filter).sort({ channel: 1, name: 1 }).lean();
  return {
    items: items.map((t) => ({ ...t, waComponents: undefined, waBodyText: whatsappBodyText(t.waComponents), platform: t.company == null, canEdit: canEditTemplate(user, t) })),
  };
});

export const POST = authed({ feature: "templates" }, async ({ req, user }) => {
  const b = await parseBody(req, emailTemplateSchema);
  const company = templateCompany(user);
  if (await Template.exists({ company, channel: "EMAIL", name: b.name })) throw conflict("A template with this name already exists");
  const t = await Template.create({ ...b, channel: "EMAIL", company, createdBy: user.id });
  return { id: String(t._id) };
});
