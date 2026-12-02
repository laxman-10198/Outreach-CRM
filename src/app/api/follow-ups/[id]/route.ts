import { z } from "zod";
import { authed, parseBody } from "@/server/lib/api";
import { notFound } from "@/server/lib/errors";
import { ownerFilter } from "@/server/lib/scope";
import { FollowUp } from "@/server/models";
import { logActivity } from "@/server/services/activity.service";

const body = z.object({ status: z.enum(["PENDING", "DONE", "CANCELLED"]).optional(), dueAt: z.coerce.date().optional() });

export const PATCH = authed<{ id: string }>({ feature: "follow_ups" }, async ({ req, user, params }) => {
  const b = await parseBody(req, body);
  const f = await FollowUp.findOneAndUpdate(
    { _id: params.id, ...ownerFilter(user) },
    { $set: { ...b, ...(b.status === "DONE" ? { completedAt: new Date() } : {}) } },
    { new: true },
  ).lean();
  if (!f) throw notFound();
  if (b.status === "DONE") await logActivity({ lead: f.lead, type: "FOLLOW_UP_COMPLETED", description: f.title, user: user.id });
  return { ok: true };
});

export const DELETE = authed<{ id: string }>({ feature: "follow_ups" }, async ({ user, params }) => {
  await FollowUp.deleteOne({ _id: params.id, ...ownerFilter(user) });
  return { ok: true };
});
