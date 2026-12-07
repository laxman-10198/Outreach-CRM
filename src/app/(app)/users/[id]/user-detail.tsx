"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowLeft, Ban, Building2, CalendarClock, Crown, KeyRound, Megaphone, Send, SlidersHorizontal, Store, UserCheck, UserMinus } from "lucide-react";
import { LeadStatusBadge } from "@/components/common/badges";
import { Panel } from "@/components/common/card-section";
import { KpiCard } from "@/components/common/kpi-card";
import { Pagination } from "@/components/common/pagination";
import { HBars } from "@/components/charts/charts";
import { ActivityTimeline } from "@/components/leads/activity-timeline";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CredentialModePicker, EditFeaturesDialog, FeatureChips, ResetPasswordDialog, RoleBadge, UserStatusBadge, useUpdateUser } from "@/components/users/user-admin";
import { useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api-client";
import { FEATURES, FEATURE_META, LEAD_STATUSES, LEAD_STATUS_META } from "@/lib/constants";
import type { ActivityItem, LeadRow, Paginated, UserRow } from "@/lib/types";
import { cn } from "@/lib/utils";

type Detail = UserRow & { createdBy?: { name: string } | null };
type Dashboard = { statusBreakdown: Record<string, number>; followUpsDue: { _id: string }[]; recentActivity: ActivityItem[] };

export function UserDetail() {
  const { id } = useParams<{ id: string }>();
  const { me, isSuperAdmin } = useMe();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const update = useUpdateUser();

  const user = useQuery({ queryKey: ["user", id], queryFn: () => api.get<{ user: Detail }>(`/api/users/${id}`).then((r) => r.user) });
  // The normal APIs, narrowed to this user with ?user=<id> (honoured for admins, within what they may see).
  const leads = useQuery({
    queryKey: ["user", id, "leads", page],
    queryFn: () => api.get<Paginated<LeadRow>>(`/api/leads${qs({ user: id, page, pageSize: 10 })}`),
    placeholderData: keepPreviousData,
  });
  const dash = useQuery({ queryKey: ["user", id, "dashboard"], queryFn: () => api.get<Dashboard>(`/api/dashboard${qs({ user: id })}`) });

  if (user.isLoading) return <Skeleton className="h-96" />;
  if (!user.data) {
    return (
      <div className="py-20 text-center">
        <p className="text-muted-foreground">User not found.</p>
        <Link href="/users" className="mt-2 inline-block text-sm font-medium text-primary hover:underline">
          Back to users
        </Link>
      </div>
    );
  }

  const u = user.data;
  const self = u._id === me?.id;
  const block = () => {
    if (u.active && !confirm(`Block ${u.name}? They'll be signed out immediately and can't sign in until you unblock them.`)) return;
    update.mutate({ id: u._id, body: { active: !u.active } });
  };
  const canBlock = !self && u.role !== "SUPER_ADMIN" && (isSuperAdmin || u.role === "USER");
  const setRole = (role: "COMPANY_ADMIN" | "USER") => {
    const msg =
      role === "COMPANY_ADMIN"
        ? `Make ${u.name} the Company Admin of ${u.company?.name ?? "their company"}? They'll be able to manage its users and keys.`
        : `Change ${u.name} to a regular User? ${u.company?.name ?? "The company"} will have no Company Admin until you pick one.`;
    if (confirm(msg)) update.mutate({ id: u._id, body: { role } });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <Link href="/users" className="mb-1 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Users
          </Link>
          <div className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-full bg-[#0f4c5c] text-base font-semibold text-white">
              {u.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{u.name}</h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{u.email}</span>
                <RoleBadge role={u.role} />
                <UserStatusBadge active={u.active} />
                {u.company && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="size-3.5" />
                    {isSuperAdmin ? (
                      <Link href={`/users?company=${u.company._id}`} className="hover:text-primary hover:underline">
                        {u.company.name}
                      </Link>
                    ) : (
                      u.company.name
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {u.role === "USER" && (
            <Button variant="outline" size="lg" onClick={() => setEditing(true)}>
              <SlidersHorizontal /> Edit features
            </Button>
          )}
          <Button variant="outline" size="lg" onClick={() => setResetting(true)}>
            <KeyRound /> Reset password
          </Button>
          {isSuperAdmin && u.role === "USER" && u.company && (
            <Button variant="outline" size="lg" disabled={update.isPending} onClick={() => setRole("COMPANY_ADMIN")}>
              <Crown /> Make Company Admin
            </Button>
          )}
          {isSuperAdmin && u.role === "COMPANY_ADMIN" && (
            <Button variant="outline" size="lg" disabled={update.isPending} onClick={() => setRole("USER")}>
              <UserMinus /> Change to User
            </Button>
          )}
          {canBlock && (
            <Button variant={u.active ? "destructive" : "default"} size="lg" disabled={update.isPending} onClick={block}>
              {u.active ? <Ban /> : <UserCheck />} {u.active ? "Block user" : "Unblock user"}
            </Button>
          )}
        </div>
      </div>

      {!u.active && (
        <div className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <Ban className="size-4" /> Blocked{u.blockedAt ? ` ${formatDistanceToNow(new Date(u.blockedAt), { addSuffix: true })}` : ""} — this user can&apos;t sign in. Their data is kept.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard icon={Store} value={u.stats.leads} label="Leads" tone="blue" hint={`+${u.stats.leadsThisWeek} this week`} />
        <KpiCard icon={Megaphone} value={u.stats.campaigns} label="Campaigns" tone="orange" />
        <KpiCard icon={Send} value={u.stats.messagesSent} label="Messages Sent" tone="teal" />
        <KpiCard icon={CalendarClock} value={dash.data?.followUpsDue.length} label="Follow-ups due (24h)" tone="purple" loading={dash.isLoading} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="space-y-5">
          <Panel
            title="Feature access"
            actions={
              u.role === "USER" && (
                <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                  Edit
                </Button>
              )
            }
          >
            {u.role !== "USER" ? (
              <FeatureChips role={u.role} features={u.features} />
            ) : (
              <ul className="grid gap-1.5 text-sm">
                {FEATURES.map((f) => {
                  const on = u.features.includes(f);
                  return (
                    <li key={f} className={cn("flex items-center gap-2", !on && "text-muted-foreground")}>
                      <span className={cn("size-2 rounded-full", on ? "bg-emerald-500" : "bg-slate-300")} />
                      {FEATURE_META[f].label}
                      <span className="ml-auto text-xs">{on ? "On" : "Off"}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {u.role === "USER" && (
            <Panel title="API keys & senders">
              <p className="mb-3 text-xs text-muted-foreground">Choose whether {u.name.split(" ")[0]} uses the company&apos;s keys and sender accounts, or must set up their own under Keys &amp; Credentials. Applies right away.</p>
              <CredentialModePicker
                value={u.credentialMode ?? "SHARED"}
                disabled={update.isPending}
                onChange={(v) => v !== (u.credentialMode ?? "SHARED") && update.mutate({ id: u._id, body: { credentialMode: v } })}
              />
            </Panel>
          )}

          <Panel title="Account">
            <dl className="grid grid-cols-[7rem_1fr] gap-2 text-sm">
              <dt className="text-muted-foreground">Created</dt>
              <dd>
                {format(new Date(u.createdAt), "PP")}
                {u.createdBy && <span className="text-muted-foreground"> by {u.createdBy.name}</span>}
              </dd>
              <dt className="text-muted-foreground">Last sign-in</dt>
              <dd>{u.lastLoginAt ? formatDistanceToNow(new Date(u.lastLoginAt), { addSuffix: true }) : "Never"}</dd>
            </dl>
          </Panel>

          <Panel title="Lead pipeline">
            <HBars rows={LEAD_STATUSES.map((s) => ({ label: LEAD_STATUS_META[s].label, value: dash.data?.statusBreakdown[s] ?? 0 }))} />
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title={`Leads added by ${u.name.split(" ")[0]}`} bodyClassName="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="pl-4">Business</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="pr-4">Added</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leads.isLoading && (
                    <TableRow>
                      <TableCell colSpan={5} className="px-4">
                        <Skeleton className="h-24" />
                      </TableCell>
                    </TableRow>
                  )}
                  {!leads.isLoading && !leads.data?.items.length && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                        No leads yet.
                      </TableCell>
                    </TableRow>
                  )}
                  {leads.data?.items.map((l) => (
                    <TableRow key={l._id}>
                      <TableCell className="pl-4">
                        <Link href={`/leads/${l._id}`} className="font-medium text-slate-900 hover:text-primary">
                          {l.name}
                        </Link>
                        <div className="text-xs text-muted-foreground">{[l.category, l.city].filter(Boolean).join(" · ")}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{l.phone ?? <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="max-w-48 truncate">{l.email ?? <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell>
                        <LeadStatusBadge status={l.status} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap pr-4 text-muted-foreground">{formatDistanceToNow(new Date(l.createdAt), { addSuffix: true })}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="border-t px-3">
              <Pagination page={page} pageSize={leads.data?.pageSize ?? 10} total={leads.data?.total ?? 0} onPage={setPage} />
            </div>
          </Panel>

          <Panel title="Recent activity">
            <div className="max-h-96 overflow-y-auto pr-1">
              <ActivityTimeline items={dash.data?.recentActivity ?? []} loading={dash.isLoading} showLead />
            </div>
          </Panel>
        </div>
      </div>

      <EditFeaturesDialog user={editing ? u : null} onOpenChange={setEditing} />
      <ResetPasswordDialog user={resetting ? u : null} onOpenChange={setResetting} />
    </div>
  );
}
