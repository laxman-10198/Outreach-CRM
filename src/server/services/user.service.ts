import type { Types } from "mongoose";
import { Campaign, CampaignMessage, Lead } from "../models";
import { pauseCampaign } from "./campaign.service";

export type UserStats = { leads: number; leadsThisWeek: number; campaigns: number; messagesSent: number };
const EMPTY: UserStats = { leads: 0, leadsThisWeek: 0, campaigns: 0, messagesSent: 0 };

/** Per-user totals in three grouped queries, rather than one query per user. */
export async function statsByUser(userIds: Types.ObjectId[]): Promise<Map<string, UserStats>> {
  const weekAgo = new Date(Date.now() - 7 * 86400_000);
  const [leads, campaigns, messages] = await Promise.all([
    Lead.aggregate<{ _id: Types.ObjectId; n: number; week: number }>([
      { $match: { owner: { $in: userIds } } },
      { $group: { _id: "$owner", n: { $sum: 1 }, week: { $sum: { $cond: [{ $gte: ["$createdAt", weekAgo] }, 1, 0] } } } },
    ]),
    Campaign.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { createdBy: { $in: userIds } } }, { $group: { _id: "$createdBy", n: { $sum: 1 } } }]),
    CampaignMessage.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { owner: { $in: userIds }, sentAt: { $ne: null } } },
      { $group: { _id: "$owner", n: { $sum: 1 } } },
    ]),
  ]);
  const out = new Map<string, UserStats>(userIds.map((id) => [String(id), { ...EMPTY }]));
  for (const l of leads) Object.assign(out.get(String(l._id)) ?? {}, { leads: l.n, leadsThisWeek: l.week });
  for (const c of campaigns) Object.assign(out.get(String(c._id)) ?? {}, { campaigns: c.n });
  for (const m of messages) Object.assign(out.get(String(m._id)) ?? {}, { messagesSent: m.n });
  return out;
}

/** Pauses (not stops, so they can be resumed) the running and scheduled campaigns of these users. Returns how many. */
export async function pauseCampaignsOf(userIds: (Types.ObjectId | string)[]) {
  const running = await Campaign.find({ createdBy: { $in: userIds }, status: { $in: ["RUNNING", "SCHEDULED"] } }).select("_id").lean();
  let paused = 0;
  for (const c of running) {
    await pauseCampaign(String(c._id)).then(() => paused++).catch(() => undefined); // may have finished meanwhile
  }
  return paused;
}

/** Mongo duplicate-key error (a unique index said no). */
export const isDuplicateKey = (e: unknown) => (e as { code?: number } | null)?.code === 11000;
