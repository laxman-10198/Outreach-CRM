import { z } from "zod";
import { followUpSchema } from "@/lib/schemas";
import { authed, parseBody, parseQuery } from "@/server/lib/api";
import { notFound } from "@/server/lib/errors";
import { canSee, ownerFilter, userParam } from "@/server/lib/scope";
import { FollowUp, Lead } from "@/server/models";
import { logActivity } from "@/server/services/activity.service";
import { changeLeadStatus } from "@/server/services/lead.service";

const q = z.object({
  status: z.enum(["PENDING", "DONE", "CANCELLED"]).default("PENDING"),
  range: z.enum(["overdue", "today", "week", "all"]).default("all"),
  mine: z.stringbool().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const GET = authed({}, async ({ req, user }) => {
  const { status, range, mine, page, pageSize } = parseQuery(req, q);
  const filter: Record<string, unknown> = { status, ...ownerFilter(user, "owner", userParam(req)) };
  const now = new Date();
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);
  if (range === "overdue") filter.dueAt = { $lt: now };
  if (range === "today") filter.dueAt = { $lte: endOfDay };
  if (range === "week") filter.dueAt = { $lte: new Date(now.getTime() + 7 * 86400_000) };
  if (mine) filter.assignee = user.id;
  const [items, total] = await Promise.all([
    FollowUp.find(filter)
      .sort({ dueAt: status === "PENDING" ? 1 : -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .populate("lead", "name status phone email")
      .populate("assignee", "name")
      .lean(),
    FollowUp.countDocuments(filter),
  ]);
  return { items, total, page, pageSize };
});

export const POST = authed({ feature: "follow_ups" }, async ({ req, user }) => {
  const b = await parseBody(req, followUpSchema);
  const lead = await Lead.findById(b.leadId).select("_id status owner").lean();
  if (!lead || !canSee(user, lead.owner)) throw notFound("Lead not found");
  const f = await FollowUp.create({ lead: lead._id, title: b.title, notes: b.notes, dueAt: b.dueAt, assignee: user.id, createdBy: user.id, owner: lead.owner });
  await logActivity({ lead: lead._id, type: "FOLLOW_UP_CREATED", description: `${b.title} — due ${b.dueAt.toUTCString()}`, user: user.id });
  if (["NEW", "CONTACTED", "INTERESTED"].includes(lead.status)) await changeLeadStatus(lead._id, "FOLLOW_UP", user.id, "Follow-up scheduled");
  return { id: String(f._id) };
});
