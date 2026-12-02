import { authed } from "@/server/lib/api";
import { normalizeRole } from "@/server/lib/auth";
import { Campaign, CampaignMessage, Lead, User } from "@/server/models";
import { statsByUser } from "@/server/services/user.service";

const DAYS = 30;

/** Super Admin dashboard: users (total / active / blocked) and leads across the whole team. */
export const GET = authed({ role: "SUPER_ADMIN" }, async () => {
  const weekAgo = new Date(Date.now() - 7 * 86400_000);
  const since = new Date(Date.now() - DAYS * 86400_000);

  const [users, totalLeads, leadsThisWeek, campaigns, messagesSent, leadsByDay] = await Promise.all([
    User.find().select("name email role active blockedAt lastLoginAt createdAt").sort({ createdAt: -1 }).lean(),
    Lead.estimatedDocumentCount(),
    Lead.countDocuments({ createdAt: { $gte: weekAgo } }),
    Campaign.estimatedDocumentCount(),
    CampaignMessage.countDocuments({ sentAt: { $ne: null } }),
    Lead.aggregate<{ _id: string; n: number }>([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, n: { $sum: 1 } } },
    ]),
  ]);

  const regular = users.filter((u) => normalizeRole(u.role) === "USER");
  const stats = await statsByUser(users.map((u) => u._id));
  const withStats = users.map((u) => ({
    _id: String(u._id),
    name: u.name,
    email: u.email,
    role: normalizeRole(u.role),
    active: u.active,
    blockedAt: u.blockedAt,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    stats: stats.get(String(u._id))!,
  }));

  const byDay = new Map(leadsByDay.map((d) => [d._id, d.n]));
  const series: { date: string; leads: number }[] = [];
  for (let i = DAYS - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
    series.push({ date, leads: byDay.get(date) ?? 0 });
  }

  return {
    kpis: {
      totalUsers: regular.length,
      activeUsers: regular.filter((u) => u.active).length,
      blockedUsers: regular.filter((u) => !u.active).length,
      superAdmins: users.length - regular.length,
      totalLeads,
      leadsThisWeek,
      campaigns,
      messagesSent,
    },
    series,
    topUsers: [...withStats].filter((u) => u.role === "USER").sort((a, b) => b.stats.leads - a.stats.leads).slice(0, 8),
    recentUsers: withStats.filter((u) => u.role === "USER").slice(0, 5),
    blocked: withStats.filter((u) => !u.active).slice(0, 5),
  };
});
