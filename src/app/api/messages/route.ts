import { z } from "zod";
import { CHANNELS, MESSAGE_STATUSES } from "@/lib/constants";
import { authed, parseQuery } from "@/server/lib/api";
import { ownerFilter, userParam } from "@/server/lib/scope";
import { CampaignMessage } from "@/server/models";

const q = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  channel: z.enum(CHANNELS).optional(),
  status: z.enum(MESSAGE_STATUSES).optional(),
  kind: z.enum(["CAMPAIGN", "DIRECT"]).optional(),
  replied: z.stringbool().optional(),
  lead: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

export const GET = authed({}, async ({ req, user }) => {
  const { page, pageSize, channel, status, kind, replied, lead } = parseQuery(req, q);
  const filter: Record<string, unknown> = { ...ownerFilter(user, "owner", userParam(req)) };
  if (channel) filter.channel = channel;
  if (status) filter.status = status;
  if (kind) filter.kind = kind;
  if (lead) filter.lead = lead;
  if (replied) filter.repliedAt = { $ne: null };
  const [items, total] = await Promise.all([
    CampaignMessage.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .select("-html -text")
      .populate("lead", "name")
      .populate("campaign", "name")
      .lean(),
    CampaignMessage.countDocuments(filter),
  ]);
  return { items, total, page, pageSize };
});
