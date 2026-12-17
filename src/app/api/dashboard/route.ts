import { authed } from "@/server/lib/api";
import { ownerFilter, userParam } from "@/server/lib/scope";
import { Types } from "mongoose";
import { Activity, Campaign, CampaignMessage, FollowUp, Lead, WaConversation, WaMessage } from "@/server/models";
import { hasFeature } from "@/server/lib/auth";
import { conversationScope } from "@/server/services/conversation.service";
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

  // WhatsApp: chats this user handles (or one employee's, for an admin with ?user=).
  let whatsapp: { conversations: number; unreadChats: number; receivedToday: number; sentToday: number } | null = null;
  if (hasFeature(user, "whatsapp")) {
    const scope = await conversationScope(user);
    const chats: Record<string, unknown> = { ...scope, status: "OPEN", ...(forUser && Types.ObjectId.isValid(forUser) ? { assignedUser: new Types.ObjectId(forUser) } : user.role === "USER" ? { assignedUser: new Types.ObjectId(user.id) } : {}) };
    const ids = await WaConversation.find(chats).select("_id").limit(50_000).distinct("_id");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [unreadChats, receivedToday, sentToday] = await Promise.all([
      WaConversation.countDocuments({ ...chats, unreadCount: { $gt: 0 } }),
      WaMessage.countDocuments({ conversation: { $in: ids }, direction: "IN", at: { $gte: today } }),
      WaMessage.countDocuments({ conversation: { $in: ids }, direction: "OUT", at: { $gte: today } }),
    ]);
    whatsapp = { conversations: ids.length, unreadChats, receivedToday, sentToday };
  }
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
    whatsapp,
    statusBreakdown: Object.fromEntries(statusAgg.map((s) => [s._id, s.n])),
    followUpsDue,
    recentCampaigns: recentCampaigns.map((c) => ({ ...c, stats: stats.get(String(c._id)) })),
    recentActivity,
  };
});
