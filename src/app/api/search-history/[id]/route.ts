import { z } from "zod";
import { authed, parseBody } from "@/server/lib/api";
import { notFound } from "@/server/lib/errors";
import { SearchHistory } from "@/server/models";

const body = z.object({ saved: z.boolean(), name: z.string().trim().max(100).optional() });

export const PATCH = authed<{ id: string }>({}, async ({ req, user, params }) => {
  const { saved, name } = await parseBody(req, body);
  const r = await SearchHistory.findOneAndUpdate({ _id: params.id, user: user.id }, { $set: { saved, name } }, { new: true }).lean();
  if (!r) throw notFound();
  return { item: r };
});

export const DELETE = authed<{ id: string }>({}, async ({ user, params }) => {
  await SearchHistory.deleteOne({ _id: params.id, user: user.id });
  return { ok: true };
});
