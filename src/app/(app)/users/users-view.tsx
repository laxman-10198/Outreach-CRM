"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Ban, Eye, KeyRound, MoreHorizontal, Search, SlidersHorizontal, UserCheck, UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/card-section";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AddUserDialog, CredentialModeBadge, EditFeaturesDialog, FeatureChips, ResetPasswordDialog, RoleBadge, UserStatusBadge, useUpdateUser } from "@/components/users/user-admin";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import type { UserRow } from "@/lib/types";

export function UsersView() {
  const { me } = useMe();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const update = useUpdateUser();
  const { data, isLoading } = useQuery({ queryKey: ["users"], queryFn: () => api.get<{ items: UserRow[] }>("/api/users").then((r) => r.items) });

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter(
      (u) =>
        (!needle || u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle)) &&
        (!status || (status === "active" ? u.active : !u.active)),
    );
  }, [data, q, status]);

  const counts = useMemo(() => {
    const users = (data ?? []).filter((u) => u.role === "USER");
    return { total: users.length, active: users.filter((u) => u.active).length, blocked: users.filter((u) => !u.active).length };
  }, [data]);

  const block = (u: UserRow) => {
    if (u.active && !confirm(`Block ${u.name}? They'll be signed out immediately and can't sign in until you unblock them.`)) return;
    update.mutate({ id: u._id, body: { active: !u.active } });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users"
        description="Add users, choose which features each one can use, and block or unblock access."
        actions={
          <Button size="lg" onClick={() => setAddOpen(true)}>
            <UserPlus /> Add user
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2 text-sm">
        {[
          { key: "", label: "All users", n: counts.total, icon: Users },
          { key: "active", label: "Active", n: counts.active, icon: UserCheck },
          { key: "blocked", label: "Blocked", n: counts.blocked, icon: Ban },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setStatus(t.key)}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-medium ring-1 transition-colors ${status === t.key ? "bg-primary text-primary-foreground ring-primary" : "bg-white text-slate-700 ring-slate-200 hover:bg-muted"}`}
          >
            <t.icon className="size-4" /> {t.label}
            <span className="tabular-nums opacity-80">{t.n}</span>
          </button>
        ))}
      </div>

      <Panel
        bodyClassName="p-0"
        title={
          <div className="relative w-72 max-w-full">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8" placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
          </div>
        }
        actions={
          <SimpleSelect
            className="h-9 w-36"
            value={status}
            onChange={setStatus}
            placeholder="Any status"
            aria-label="Status"
            options={[
              { value: "", label: "Any status" },
              { value: "active", label: "Active" },
              { value: "blocked", label: "Blocked" },
            ]}
          />
        }
      >
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="pl-4">User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Features</TableHead>
                <TableHead className="text-right">Leads</TableHead>
                <TableHead>Last sign-in</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7} className="px-4">
                      <Skeleton className="h-9" />
                    </TableCell>
                  </TableRow>
                ))}
              {!isLoading && !rows.length && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                    {data?.length ? "No users match these filters." : "No users yet."}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((u) => {
                const self = u._id === me?.id;
                return (
                  <TableRow key={u._id} className="cursor-pointer" onClick={() => router.push(`/users/${u._id}`)}>
                    <TableCell className="pl-4">
                      <Link href={`/users/${u._id}`} className="font-medium text-slate-900 hover:text-primary" onClick={(e) => e.stopPropagation()}>
                        {u.name} {self && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                      </Link>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <RoleBadge role={u.role} />
                        <CredentialModeBadge role={u.role} mode={u.credentialMode} />
                      </div>
                    </TableCell>
                    <TableCell className="max-w-72">
                      <FeatureChips role={u.role} features={u.features} />
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="font-semibold tabular-nums">{u.stats.leads.toLocaleString()}</span>
                      {u.stats.leadsThisWeek > 0 && <div className="text-xs text-muted-foreground">+{u.stats.leadsThisWeek} this week</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                      {u.lastLoginAt ? formatDistanceToNow(new Date(u.lastLoginAt), { addSuffix: true }) : "Never"}
                    </TableCell>
                    <TableCell>
                      <UserStatusBadge active={u.active} />
                    </TableCell>
                    <TableCell className="pr-4" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${u.name}`} />}>
                          <MoreHorizontal />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem onClick={() => router.push(`/users/${u._id}`)}>
                            <Eye /> View data
                          </DropdownMenuItem>
                          {u.role === "USER" && (
                            <DropdownMenuItem onClick={() => setEditing(u)}>
                              <SlidersHorizontal /> Edit features
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => setResetting(u)}>
                            <KeyRound /> Reset password
                          </DropdownMenuItem>
                          {!self && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant={u.active ? "destructive" : "default"} onClick={() => block(u)}>
                                {u.active ? <Ban /> : <UserCheck />} {u.active ? "Block user" : "Unblock user"}
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Panel>

      <AddUserDialog open={addOpen} onOpenChange={setAddOpen} />
      <EditFeaturesDialog user={editing} onOpenChange={(o) => !o && setEditing(null)} />
      <ResetPasswordDialog user={resetting} onOpenChange={(o) => !o && setResetting(null)} />
    </div>
  );
}
