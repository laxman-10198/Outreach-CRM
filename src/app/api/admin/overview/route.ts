import { Types } from "mongoose";
import { authed } from "@/server/lib/api";
import { isSuperAdmin, normalizeRole } from "@/server/lib/auth";
import { Campaign, CampaignMessage, Company, Lead, User } from "@/server/models";
import { statsByUser } from "@/server/services/user.service";

const DAYS = 30;

/**
 * Admin dashboard: users (total / active / blocked), leads, campaigns and messages.
 * The Super Admin sees the whole platform; a Company Admin sees their company.
 */
export const GET = authed({ role: "COMPANY_ADMIN" }, async ({ user }) => {
  const weekAgo = new Date(Date.now() - 7 * 86400_000);
  const since = new Date(Date.now() - DAYS * 86400_000);
  const sa = isSuperAdmin(user);
  const memberIds = user.memberIds.map((id) => new Types.ObjectId(id));
  const own = (field: string) => (sa ? {} : { [field]: { $in: memberIds } });

  const [users, totalLeads, leadsThisWeek, campaigns, messagesSent, leadsByDay, companies] = await Promise.all([
    User.find(sa ? { role: { $ne: "SUPER_ADMIN" } } : { company: new Types.ObjectId(user.company!) })
      .select("name email role company active blockedAt lastLoginAt createdAt")
      .populate("company", "name")
      .sort({ createdAt: -1 })
      .lean(),
    sa ? Lead.estimatedDocumentCount() : Lead.countDocuments(own("owner")),
    Lead.countDocuments({ ...own("owner"), createdAt: { $gte: weekAgo } }),
    sa ? Campaign.estimatedDocumentCount() : Campaign.countDocuments(own("createdBy")),
    CampaignMessage.countDocuments({ ...own("owner"), sentAt: { $ne: null } }),
    Lead.aggregate<{ _id: string; n: number }>([
      { $match: { ...own("owner"), createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, n: { $sum: 1 } } },
    ]),
    sa ? Company.find().select("active").lean() : Promise.resolve([]),
  ]);

  const others = users.filter((u) => String(u._id) !== user.id);
  const stats = await statsByUser(users.map((u) => u._id));
  const withStats = others.map((u) => ({
    _id: String(u._id),
    name: u.name,
    email: u.email,
    role: normalizeRole(u.role),
    company: (u.company as { name?: string } | null)?.name ?? null,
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
      totalUsers: others.length,
      activeUsers: others.filter((u) => u.active).length,
      blockedUsers: others.filter((u) => !u.active).length,
      companies: sa ? companies.length : null,
      activeCompanies: sa ? companies.filter((c) => c.active).length : null,
      totalLeads,
      leadsThisWeek,
      campaigns,
      messagesSent,
    },
    series,
    topUsers: [...withStats].sort((a, b) => b.stats.leads - a.stats.leads).slice(0, 8),
    recentUsers: withStats.slice(0, 5),
    blocked: withStats.filter((u) => !u.active).slice(0, 5),
  };
});
