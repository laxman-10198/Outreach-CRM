import { authed } from "@/server/lib/api";
import { ownerFilter, userParam } from "@/server/lib/scope";
import { Activity, Campaign, CampaignMessage, FollowUp, Lead } from "@/server/models";
import { campaignStats } from "@/server/services/campaign.service";

/** Personal dashboard: the user's own numbers. An admin gets everyone's they can see, or one user's with ?user=<id>. */
export const GET = authed({}, async ({ req, user }) => {
  const forUser = userParam(req);
  const own = ownerFilter(user, "owner", forUser);
  const ownCampaigns = ownerFilter(user, "createdBy", forUser);
  const weekAgo = new Date(Date.now() - 7 * 86400_000);
  const [totalLeads, withPhone, withEmail, newThisWeek, campaigns, msgAgg, followUpsDue, recentCampaigns, recentActivity, statusAgg] = await Promise.all([
    Lead.countDocuments(own),
    Lead.countDocuments({ ...own, phone: { $nin: [null, ""] } }),
    Lead.countDocuments({ ...own, email: { $nin: [null, ""] } }),
    Lead.countDocuments({ ...own, createdAt: { $gte: weekAgo } }),
    Campaign.countDocuments(ownCampaigns),
    CampaignMessage.aggregate([
      { $match: own },
      { $group: { _id: null, sent: { $sum: { $cond: [{ $ifNull: ["$sentAt", false] }, 1, 0] } }, replies: { $sum: { $cond: [{ $ifNull: ["$repliedAt", false] }, 1, 0] } } } },
    ]),
    FollowUp.find({ ...own, status: "PENDING", dueAt: { $lte: new Date(Date.now() + 86400_000) } }).sort({ dueAt: 1 }).limit(6).populate("lead", "name").lean(),
    Campaign.find(ownCampaigns).sort({ createdAt: -1 }).limit(5).lean(),
    Activity.find(own).sort({ createdAt: -1 }).limit(10).populate("lead", "name").populate("user", "name").lean(),
    Lead.aggregate([{ $match: own }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const stats = await campaignStats(recentCampaigns.map((c) => c._id));
  return {
    kpis: {
      totalLeads,
      withPhone,
      withEmail,
      newThisWeek,
      campaigns,
      messagesSent: msgAgg[0]?.sent ?? 0,
      replies: msgAgg[0]?.replies ?? 0,
    },
    statusBreakdown: Object.fromEntries(statusAgg.map((s) => [s._id, s.n])),
    followUpsDue,
    recentCampaigns: recentCampaigns.map((c) => ({ ...c, stats: stats.get(String(c._id)) })),
    recentActivity,
  };
});
