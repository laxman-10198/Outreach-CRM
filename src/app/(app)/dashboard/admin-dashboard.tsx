"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Ban, Building2, ChevronRight, Megaphone, Send, ShieldCheck, Store, UserCheck, UserPlus, Users } from "lucide-react";
import { Panel } from "@/components/common/card-section";
import { KpiCard } from "@/components/common/kpi-card";
import { DailyLine } from "@/components/charts/charts";
import { Button, buttonVariants } from "@/components/ui/button";
import { AddUserDialog, UserStatusBadge, useUpdateUser } from "@/components/users/user-admin";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import type { Role } from "@/lib/constants";

type OverviewUser = {
  _id: string;
  name: string;
  email: string;
  role: Role;
  company: string | null;
  active: boolean;
  blockedAt?: string;
  lastLoginAt?: string;
  createdAt: string;
  stats: { leads: number; leadsThisWeek: number; campaigns: number; messagesSent: number };
};

type Overview = {
  kpis: {
    totalUsers: number;
    activeUsers: number;
    blockedUsers: number;
    companies: number | null;
    activeCompanies: number | null;
    totalLeads: number;
    leadsThisWeek: number;
    campaigns: number;
    messagesSent: number;
  };
  series: { date: string; leads: number }[];
  topUsers: OverviewUser[];
  recentUsers: OverviewUser[];
  blocked: OverviewUser[];
};

export function AdminDashboard() {
  const { me, isSuperAdmin } = useMe();
  const [addOpen, setAddOpen] = useState(false);
  const update = useUpdateUser();
  const { data, isLoading } = useQuery({ queryKey: ["admin-overview"], queryFn: () => api.get<Overview>("/api/admin/overview"), refetchInterval: 30_000 });
  const k = data?.kpis;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back{me ? `, ${me.name.split(" ")[0]}` : ""}</h1>
          <p className="text-sm text-muted-foreground">
            {isSuperAdmin
              ? "The platform at a glance: companies, users and the leads they're bringing in."
              : `${me?.companyName ?? "Your team"} at a glance: users, access and the leads they're bringing in.`}
          </p>
        </div>
        <div className="flex gap-2">
          {isSuperAdmin && (
            <Link href="/companies" className={buttonVariants({ variant: "outline", size: "lg" })}>
              <Building2 /> Companies
            </Link>
          )}
          <Link href="/users" className={buttonVariants({ variant: "outline", size: "lg" })}>
            <ShieldCheck /> Manage users
          </Link>
          <Button size="lg" onClick={() => setAddOpen(true)}>
            <UserPlus /> Add user
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <KpiCard
          icon={Users}
          value={k?.totalUsers}
          label="Total Users"
          tone="blue"
          loading={isLoading}
          hint={k?.companies != null ? `in ${k.companies} compan${k.companies === 1 ? "y" : "ies"}` : undefined}
        />
        <KpiCard icon={UserCheck} value={k?.activeUsers} label="Active Users" tone="green" loading={isLoading} />
        <KpiCard icon={Ban} value={k?.blockedUsers} label="Blocked Users" tone="rose" loading={isLoading} />
        <KpiCard icon={Store} value={k?.totalLeads} label="Total Leads" tone="purple" loading={isLoading} hint={k ? `+${k.leadsThisWeek.toLocaleString()} this week` : undefined} />
        <KpiCard icon={Megaphone} value={k?.campaigns} label="Campaigns" tone="orange" loading={isLoading} />
        <KpiCard icon={Send} value={k?.messagesSent} label="Messages Sent" tone="teal" loading={isLoading} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Leads added — last 30 days" icon={<Store className="size-4 text-sky-600" />}>
          <DailyLine data={data?.series ?? []} dataKey="leads" name="Leads" />
        </Panel>

        <Panel title="Blocked users" icon={<Ban className="size-4 text-rose-600" />} bodyClassName="p-0">
          {!data?.blocked.length ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">No one is blocked.</p>
          ) : (
            <ul className="divide-y">
              {data.blocked.map((u) => (
                <li key={u._id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/users/${u._id}`} className="block truncate text-sm font-medium text-slate-800 hover:text-primary">
                      {u.name}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">
                      {u.blockedAt ? `Blocked ${formatDistanceToNow(new Date(u.blockedAt), { addSuffix: true })}` : u.email}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ id: u._id, body: { active: true } })}>
                    Unblock
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel
          title="Leads by user"
          icon={<Users className="size-4 text-violet-600" />}
          actions={
            <Link href="/users" className="text-sm font-medium text-primary hover:underline">
              All users →
            </Link>
          }
          bodyClassName="p-0"
        >
          {!data?.topUsers.length ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">No users yet. Add your first user to get started.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-4 py-2 font-medium">User</th>
                    <th className="px-2 py-2 font-medium">Status</th>
                    <th className="px-2 py-2 text-right font-medium">Leads</th>
                    <th className="px-2 py-2 text-right font-medium">This week</th>
                    <th className="px-2 py-2 text-right font-medium">Campaigns</th>
                    <th className="w-36 px-4 py-2 font-medium">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.topUsers.map((u) => {
                    const share = k?.totalLeads ? Math.round((u.stats.leads / k.totalLeads) * 100) : 0;
                    return (
                      <tr key={u._id} className="hover:bg-muted/40">
                        <td className="px-4 py-2.5">
                          <Link href={`/users/${u._id}`} className="font-medium hover:text-primary">
                            {u.name}
                          </Link>
                          <div className="text-xs text-muted-foreground">
                            {u.email}
                            {isSuperAdmin && u.company && <span> · {u.company}</span>}
                          </div>
                        </td>
                        <td className="px-2">
                          <UserStatusBadge active={u.active} />
                        </td>
                        <td className="px-2 text-right font-semibold tabular-nums">{u.stats.leads.toLocaleString()}</td>
                        <td className="px-2 text-right tabular-nums text-muted-foreground">+{u.stats.leadsThisWeek.toLocaleString()}</td>
                        <td className="px-2 text-right tabular-nums">{u.stats.campaigns.toLocaleString()}</td>
                        <td className="px-4">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                            </div>
                            <span className="w-9 text-right text-xs tabular-nums">{share}%</span>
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

        <Panel title="Newest users" icon={<UserPlus className="size-4 text-emerald-600" />} bodyClassName="p-2">
          {!data?.recentUsers.length ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">No users yet.</p>
          ) : (
            <ul>
              {data.recentUsers.map((u) => (
                <li key={u._id}>
                  <Link href={`/users/${u._id}`} className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-muted">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0f4c5c] text-xs font-semibold text-white">
                      {u.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800">{u.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        Joined {formatDistanceToNow(new Date(u.createdAt), { addSuffix: true })} · {u.stats.leads.toLocaleString()} leads
                      </span>
                    </span>
                    <ChevronRight className="size-4 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <AddUserDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}
