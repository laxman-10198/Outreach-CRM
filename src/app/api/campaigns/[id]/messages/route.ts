import { z } from "zod";
import { MESSAGE_STATUSES } from "@/lib/constants";
import { authed, parseQuery } from "@/server/lib/api";
import { notFound } from "@/server/lib/errors";
import { canSee } from "@/server/lib/scope";
import { Campaign, CampaignMessage } from "@/server/models";

const q = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(MESSAGE_STATUSES).optional(),
});

export const GET = authed<{ id: string }>({ feature: "campaigns" }, async ({ req, user, params }) => {
  const { page, pageSize, status } = parseQuery(req, q);
  const c = await Campaign.findById(params.id).select("createdBy").lean();
  if (!c || !canSee(user, c.createdBy)) throw notFound("Campaign not found");
  const filter = { campaign: params.id, ...(status ? { status } : {}) };
  const [items, total] = await Promise.all([
    CampaignMessage.find(filter)
      .sort({ order: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .select("-html -text")
      .populate("lead", "name")
      .lean(),
    CampaignMessage.countDocuments(filter),
  ]);
  return { items, total, page, pageSize };
});
