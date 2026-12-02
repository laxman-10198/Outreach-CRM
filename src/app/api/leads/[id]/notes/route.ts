import { z } from "zod";
import { authed, parseBody } from "@/server/lib/api";
import { notFound } from "@/server/lib/errors";
import { canSee } from "@/server/lib/scope";
import { Lead } from "@/server/models";
import { logActivity } from "@/server/services/activity.service";

const body = z.object({ text: z.string().trim().min(1, "Write a note").max(5000) });

export const POST = authed<{ id: string }>({ feature: "leads" }, async ({ req, user, params }) => {
  const { text } = await parseBody(req, body);
  const lead = await Lead.findById(params.id).select("owner").lean();
  if (!lead || !canSee(user, lead.owner)) throw notFound("Lead not found");
  await logActivity({ lead: params.id, type: "NOTE_ADDED", description: text, user: user.id });
  return { ok: true };
});
