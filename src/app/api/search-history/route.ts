import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { SearchHistory } from "@/server/models";

const q = z.object({ saved: z.stringbool().optional() });

export const GET = authed({ feature: "lead_search" }, async ({ req, user }) => {
  const { saved } = parseQuery(req, q);
  const items = await SearchHistory.find({ user: user.id, ...(saved ? { saved: true } : {}) })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return { items };
});
