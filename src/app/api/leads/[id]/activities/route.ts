import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { notFound } from "@/server/lib/errors";
import { canSee } from "@/server/lib/scope";
import { Activity, Lead } from "@/server/models";

const q = z.object({ before: z.coerce.date().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) });

export const GET = authed<{ id: string }>({}, async ({ req, user, params }) => {
  const { before, limit } = parseQuery(req, q);
  const lead = await Lead.findById(params.id).select("owner").lean();
  if (!lead || !canSee(user, lead.owner)) throw notFound("Lead not found");
  const items = await Activity.find({ lead: params.id, ...(before ? { createdAt: { $lt: before } } : {}) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate("user", "name")
    .lean();
  return { items, hasMore: items.length === limit };
});
