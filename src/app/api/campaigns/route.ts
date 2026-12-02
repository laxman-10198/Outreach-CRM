import { z } from "zod";
import { CAMPAIGN_STATUSES, CHANNELS } from "@/lib/constants";
import { campaignCreateSchema } from "@/lib/schemas";
import { authed, parseBody, parseQuery } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { ownerFilter, userParam } from "@/server/lib/scope";
import { Campaign } from "@/server/models";
import { campaignStats, createCampaign } from "@/server/services/campaign.service";

const q = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  channel: z.enum(CHANNELS).optional(),
});

export const GET = authed({ feature: "campaigns" }, async ({ req, user }) => {
  const { page, pageSize, status, channel } = parseQuery(req, q);
  const filter = { ...ownerFilter(user, "createdBy", userParam(req)), ...(status ? { status } : {}), ...(channel ? { channel } : {}) };
  const [rows, total] = await Promise.all([
    Campaign.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .populate("template", "name")
      .populate("emailAccount", "email")
      .populate("whatsappAccount", "name displayPhone")
      .lean(),
    Campaign.countDocuments(filter),
  ]);
  const stats = await campaignStats(rows.map((r) => r._id));
  return { items: rows.map((r) => ({ ...r, stats: stats.get(String(r._id)) })), total, page, pageSize };
});

export const POST = authed({ feature: "campaigns", rateLimit: { limit: 20, windowSec: 60 } }, async ({ req, user }) => {
  const input = await parseBody(req, campaignCreateSchema);
  const c = await createCampaign(input, user);
  await audit(req, user.id, "campaign.create", "campaign", String(c._id), { name: c.name, recipients: c.totalRecipients, channel: c.channel });
  return { id: String(c._id), totalRecipients: c.totalRecipients };
});
