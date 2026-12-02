import { z } from "zod";
import { CHANNELS } from "@/lib/constants";
import { emailTemplateSchema } from "@/lib/schemas";
import { authed, parseBody, parseQuery } from "@/server/lib/api";
import { Template } from "@/server/models";
import { whatsappBodyText } from "@/server/services/template.service";

const q = z.object({ channel: z.enum(CHANNELS).optional(), approvedOnly: z.stringbool().optional() });

export const GET = authed({}, async ({ req }) => {
  const { channel, approvedOnly } = parseQuery(req, q);
  const filter: Record<string, unknown> = {};
  if (channel) filter.channel = channel;
  if (approvedOnly) filter.$or = [{ channel: "EMAIL" }, { waStatus: "APPROVED" }];
  const items = await Template.find(filter).sort({ channel: 1, name: 1 }).lean();
  return { items: items.map((t) => ({ ...t, waComponents: undefined, waBodyText: whatsappBodyText(t.waComponents) })) };
});

export const POST = authed({ feature: "templates" }, async ({ req, user }) => {
  const b = await parseBody(req, emailTemplateSchema);
  const t = await Template.create({ ...b, channel: "EMAIL", createdBy: user.id });
  return { id: String(t._id) };
});
