import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { ownerFilter, userParam } from "@/server/lib/scope";
import { CampaignMessage, Lead } from "@/server/models";

const q = z.object({ days: z.coerce.number().int().min(7).max(365).default(30) });

export const GET = authed({ feature: "analytics" }, async ({ req, user }) => {
  const { days } = parseQuery(req, q);
  const own = ownerFilter(user, "owner", userParam(req));
  const since = new Date(Date.now() - days * 86400_000);
  const dayKey = { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } };

  const [leadsByDay, messagesByDay, byChannel, byStatus, bySource, topCities, funnel] = await Promise.all([
    Lead.aggregate([{ $match: { ...own, createdAt: { $gte: since } } }, { $group: { _id: dayKey, leads: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    CampaignMessage.aggregate([
      { $match: { ...own, sentAt: { $gte: since } } },
      { $group: { _id: { d: { $dateToString: { format: "%Y-%m-%d", date: "$sentAt" } }, c: "$channel" }, n: { $sum: 1 } } },
    ]),
    CampaignMessage.aggregate([
      { $match: { ...own, createdAt: { $gte: since } } },
      {
        $group: {
          _id: "$channel",
          sent: { $sum: { $cond: [{ $ifNull: ["$sentAt", false] }, 1, 0] } },
          delivered: { $sum: { $cond: [{ $ifNull: ["$deliveredAt", false] }, 1, 0] } },
          opened: { $sum: { $cond: [{ $or: [{ $ifNull: ["$openedAt", false] }, { $ifNull: ["$readAt", false] }] }, 1, 0] } },
          replied: { $sum: { $cond: [{ $ifNull: ["$repliedAt", false] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] } },
        },
      },
    ]),
    Lead.aggregate([{ $match: own }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { ...own, createdAt: { $gte: since } } }, { $group: { _id: "$source", n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { ...own, city: { $nin: [null, ""] } } }, { $group: { _id: "$city", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]),
    Lead.aggregate([
      { $match: { ...own, createdAt: { $gte: since } } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          contacted: { $sum: { $cond: [{ $ifNull: ["$lastContactedAt", false] }, 1, 0] } },
          interested: { $sum: { $cond: [{ $in: ["$status", ["INTERESTED", "FOLLOW_UP", "CONVERTED"]] }, 1, 0] } },
          converted: { $sum: { $cond: [{ $eq: ["$status", "CONVERTED"] }, 1, 0] } },
        },
      },
    ]),
  ]);

  // Dense daily series so charts have no gaps.
  const series: { date: string; leads: number; email: number; whatsapp: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
    series.push({
      date,
      leads: leadsByDay.find((x) => x._id === date)?.leads ?? 0,
      email: messagesByDay.find((x) => x._id.d === date && x._id.c === "EMAIL")?.n ?? 0,
      whatsapp: messagesByDay.find((x) => x._id.d === date && x._id.c === "WHATSAPP")?.n ?? 0,
    });
  }
  return {
    series,
    byChannel: Object.fromEntries(byChannel.map((c) => [c._id, { ...c, _id: undefined }])),
    byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.n])),
    bySource: Object.fromEntries(bySource.map((s) => [s._id, s.n])),
    topCities: topCities.map((c) => ({ city: c._id, leads: c.n })),
    funnel: funnel[0] ?? { total: 0, contacted: 0, interested: 0, converted: 0 },
  };
});
