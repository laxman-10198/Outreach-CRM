import { z } from "zod";
import { ACTIVITY_TYPES, CHANNELS } from "@/lib/constants";
import { authed, parseQuery } from "@/server/lib/api";
import { ownerFilter, userParam } from "@/server/lib/scope";
import { Activity } from "@/server/models";

const q = z.object({
  type: z.enum(ACTIVITY_TYPES).optional(),
  channel: z.enum(CHANNELS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

export const GET = authed({ feature: "activity" }, async ({ req, user }) => {
  const { type, channel, page, pageSize } = parseQuery(req, q);
  const filter = { ...ownerFilter(user, "owner", userParam(req)), ...(type ? { type } : {}), ...(channel ? { channel } : {}) };
  const [items, total] = await Promise.all([
    Activity.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate("lead", "name").populate("user", "name").lean(),
    Activity.countDocuments(filter),
  ]);
  return { items, total, page, pageSize };
});
