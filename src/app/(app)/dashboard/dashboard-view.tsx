"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ChevronRight, Download, FileUp, Filter, Mail, Megaphone, MessageCircle, MessagesSquare, Phone, Search, Send, Store, UserPlus, Users } from "lucide-react";
import { CampaignStatusBadge, ChannelBadge } from "@/components/common/badges";
import { Panel } from "@/components/common/card-section";
import { KpiCard } from "@/components/common/kpi-card";
import { HBars } from "@/components/charts/charts";
import { ActivityTimeline } from "@/components/leads/activity-timeline";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { LEAD_STATUSES, LEAD_STATUS_META } from "@/lib/constants";
import type { Feature } from "@/lib/constants";
import type { ActivityItem, CampaignRow } from "@/lib/types";
import { AnalyticsView } from "../analytics/analytics-view";
import { AdminDashboard } from "./admin-dashboard";

type Dashboard = {
  kpis: { totalLeads: number; withPhone: number; withEmail: number; newThisWeek: number; campaigns: number; messagesSent: number; replies: number };
  whatsapp: { conversations: number; unreadChats: number; receivedToday: number; sentToday: number } | null;
  statusBreakdown: Record<string, number>;
  followUpsDue: { _id: string; title: string; dueAt: string; lead?: { _id: string; name: string } }[];
  recentCampaigns: CampaignRow[];
  recentActivity: ActivityItem[];
};

export function DashboardView() {
  const { isAdmin, isLoading, has } = useMe();
  if (isLoading) return null;
  return (
    <div className="space-y-10">
      {isAdmin ? <AdminDashboard /> : <UserDashboard />}
      {/* Analytics sits right under the dashboard for anyone who has the Analytics feature. */}
      {has("analytics") && (
        <section className="border-t pt-8">
          <AnalyticsView embedded />
        </section>
      )}
    </div>
  );
}

function UserDashboard() {
  const { me, has, isSuperAdmin } = useMe();
  const { data, isLoading } = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<Dashboard>("/api/dashboard"), refetchInterval: 30_000 });
  const k = data?.kpis;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back{me ? `, ${me.name.split(" ")[0]}` : ""}</h1>
        <p className="text-sm text-muted-foreground">Here&apos;s what&apos;s happening with your leads and outreach.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <KpiCard icon={Store} value={k?.totalLeads} label="Total Leads" tone="blue" loading={isLoading} hint={k ? `+${k.newThisWeek} this week` : undefined} />
        <KpiCard icon={Phone} value={k?.withPhone} label="Valid Phone Numbers" tone="green" loading={isLoading} />
        <KpiCard icon={Mail} value={k?.withEmail} label="Valid Email Addresses" tone="purple" loading={isLoading} />
        <KpiCard icon={Users} value={k?.campaigns} label="Campaigns" tone="orange" loading={isLoading} />
        <KpiCard icon={Send} value={k?.messagesSent} label="Messages Sent" tone="teal" loading={isLoading} />
        <KpiCard icon={Filter} value={k?.replies} label="Responses" tone="lime" loading={isLoading} />
      </div>

      {data?.whatsapp && (
        <Link href="/whatsapp-inbox" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard icon={MessagesSquare} value={data.whatsapp.conversations} label="WhatsApp Chats" tone="green" />
          <KpiCard icon={MessagesSquare} value={data.whatsapp.unreadChats} label="Unread Chats" tone="orange" />
          <KpiCard icon={MessagesSquare} value={data.whatsapp.receivedToday} label="Received Today" tone="teal" />
          <KpiCard icon={Send} value={data.whatsapp.sentToday} label="Sent Today" tone="blue" />
        </Link>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Recent Campaigns" icon={<Megaphone className="size-4 text-violet-600" />} actions={<Link href="/campaigns" className="text-sm font-medium text-primary hover:underline">View all →</Link>} bodyClassName="p-0">
          {!data?.recentCampaigns.length ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">No campaigns yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-4 py-2 font-medium">Campaign</th>
                    <th className="px-2 py-2 font-medium">Channel</th>
                    <th className="px-2 py-2 text-right font-medium">Recipients</th>
                    <th className="px-2 py-2 font-medium">Status</th>
                    <th className="w-40 px-4 py-2 font-medium">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.recentCampaigns.map((c) => {
                    const done = c.stats?.total ? Math.round(((c.stats.total - c.stats.pending) / c.stats.total) * 100) : 0;
                    return (
                      <tr key={c._id}>
                        <td className="px-4 py-2.5"><Link href={`/campaigns/${c._id}`} className="font-medium hover:text-primary">{c.name}</Link></td>
                        <td className="px-2"><ChannelBadge channel={c.channel} /></td>
                        <td className="px-2 text-right tabular-nums">{c.totalRecipients.toLocaleString()}</td>
                        <td className="px-2"><CampaignStatusBadge status={c.status} /></td>
                        <td className="px-4">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-primary" style={{ width: `${done}%` }} /></div>
                            <span className="w-9 text-right text-xs tabular-nums">{done}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Quick Actions" bodyClassName="p-2">
          <ul>
            {(
              [
                { href: "/lead-search", icon: Search, label: "Find new businesses", feature: "lead_search" },
                { href: "/campaigns/new", icon: Mail, label: "Create Email Campaign", feature: "campaigns" },
                { href: "/campaigns/new", icon: MessageCircle, label: "Create WhatsApp Campaign", feature: "campaigns" },
                { href: "/leads", icon: UserPlus, label: "Add New Lead", feature: "leads", adds: true },
                { href: "/leads", icon: FileUp, label: "Import Leads (CSV / Excel)", feature: "leads", adds: true },
                { href: "/leads", icon: Download, label: "Export Leads", feature: "leads" },
              ] satisfies { href: string; icon: typeof Search; label: string; feature: Feature; adds?: boolean }[]
            )
              .filter((a) => has(a.feature) && !(a.adds && isSuperAdmin))
              .map((a) => (
                <li key={a.label}>
                  <Link href={a.href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-muted">
                    <a.icon className="size-4 text-slate-500" /> <span className="flex-1">{a.label}</span> <ChevronRight className="size-4 text-slate-400" />
                  </Link>
                </li>
              ))}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Lead pipeline">
          <HBars rows={LEAD_STATUSES.map((s) => ({ label: LEAD_STATUS_META[s].label, value: data?.statusBreakdown[s] ?? 0 }))} />
        </Panel>
        <Panel title="Follow-ups due" actions={<Link href="/follow-ups" className="text-sm font-medium text-primary hover:underline">All →</Link>}>
          {!data?.followUpsDue.length ? (
            <p className="text-sm text-muted-foreground">Nothing due in the next 24 hours.</p>
          ) : (
            <ul className="divide-y">
              {data.followUpsDue.map((f) => (
                <li key={f._id} className="py-2">
                  <p className="text-sm font-medium text-slate-800">{f.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {f.lead && <Link href={`/leads/${f.lead._id}`} className="text-primary hover:underline">{f.lead.name}</Link>} · {formatDistanceToNow(new Date(f.dueAt), { addSuffix: true })}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Latest activity" actions={<Link href="/activity" className="text-sm font-medium text-primary hover:underline">All →</Link>}>
          <div className="max-h-80 overflow-y-auto pr-1">
            <ActivityTimeline items={data?.recentActivity ?? []} loading={isLoading} showLead />
          </div>
        </Panel>
      </div>
    </div>
  );
}
