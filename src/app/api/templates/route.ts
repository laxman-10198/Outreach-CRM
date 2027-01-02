import { z } from "zod";
import { CHANNELS, WA_TEST_ONLY_TEMPLATES } from "@/lib/constants";
import { emailTemplateSchema } from "@/lib/schemas";
import { authed, parseBody, parseQuery } from "@/server/lib/api";
import { conflict } from "@/server/lib/errors";
import { canEditTemplate, templateCompany, templateFilter, templateOwner } from "@/server/lib/scope";
import { sanitizeEmailHtml } from "@/lib/sanitize-email-html";
import { Template } from "@/server/models";
import { whatsappBodyText } from "@/server/services/template.service";

const q = z.object({ channel: z.enum(CHANNELS).optional(), approvedOnly: z.stringbool().optional() });

export const GET = authed({}, async ({ req, user }) => {
  const { channel, approvedOnly } = parseQuery(req, q);
  const filter: Record<string, unknown> = { ...templateFilter(user) };
  if (channel) filter.channel = channel;
  if (approvedOnly) {
    filter.$or = [{ channel: "EMAIL" }, { waStatus: "APPROVED" }];
    // Pickers for sending: hide Meta's sample template, which fails (#131058) from real business numbers.
    filter.waName = { $nin: WA_TEST_ONLY_TEMPLATES };
  }
  const items = await Template.find(filter).sort({ channel: 1, name: 1 }).populate("owner", "name").lean();
  return {
    items: items.map((t) => {
      const owner = t.owner as unknown as { _id: unknown; name?: string } | null;
      return {
        ...t,
        owner: owner ? { _id: String(owner._id), name: owner.name ?? "" } : null,
        waComponents: undefined,
        waBodyText: whatsappBodyText(t.waComponents),
        platform: t.company == null,
        personal: !!owner,
        mine: !!owner && String(owner._id) === user.id,
        canEdit: canEditTemplate(user, { company: t.company, owner: owner?._id }),
      };
    }),
  };
});

export const POST = authed({ feature: "templates" }, async ({ req, user }) => {
  const b = await parseBody(req, emailTemplateSchema);
  const company = templateCompany(user);
  // Employees' templates are personal; the Company Admin's are shared with the team.
  const owner = templateOwner(user);
  if (await Template.exists({ company, owner, channel: "EMAIL", name: b.name })) throw conflict(owner ? "You already have a template with this name" : "A team template with this name already exists");
  const t = await Template.create({ ...b, html: sanitizeEmailHtml(b.html), channel: "EMAIL", company, owner, createdBy: user.id });
  return { id: String(t._id) };
});
