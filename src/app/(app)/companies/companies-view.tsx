"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Ban, Building2, Loader2, MoreHorizontal, Pencil, Plus, Search, UserCheck, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { Panel } from "@/components/common/card-section";
import { Field } from "@/components/common/field";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AddUserDialog, UserStatusBadge, useCompanies } from "@/components/users/user-admin";
import { api } from "@/lib/api-client";
import { companyCreateSchema, companyUpdateSchema } from "@/lib/schemas";
import type { CompanyRow } from "@/lib/types";

function useUpdateCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: z.infer<typeof companyUpdateSchema> }) => api.patch<{ pausedCampaigns: number }>(`/api/companies/${id}`, body),
    onSuccess: (r, v) => {
      toast.success(
        v.body.active === false
          ? `Company blocked — its users are signed out${r.pausedCampaigns ? ` and ${r.pausedCampaigns} campaign(s) paused` : ""}`
          : v.body.active === true
            ? "Company unblocked"
            : "Company updated",
      );
      qc.invalidateQueries({ queryKey: ["companies"] });
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["admin-overview"] });
    },
    onError: (e) => toast.error(e.message),
  });
}

export function CompaniesView() {
  const { data, isLoading } = useCompanies();
  const update = useUpdateCompany();
  const [q, setQ] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [renaming, setRenaming] = useState<CompanyRow | null>(null);
  const [addAdminFor, setAddAdminFor] = useState<string | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.admin?.email.toLowerCase().includes(needle));
  }, [data, q]);

  const block = (c: CompanyRow) => {
    if (c.active && !confirm(`Block ${c.name}? Everyone in the company is signed out and can't sign in, and their running campaigns are paused.`)) return;
    update.mutate({ id: c._id, body: { active: !c.active } });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Companies"
        description="Each company has one Company Admin, who adds the company's users, decides what they can use and sets up the company's own keys."
        actions={
          <Button size="lg" onClick={() => setAddOpen(true)}>
            <Plus /> Add company
          </Button>
        }
      />

      <Panel
        bodyClassName="p-0"
        title={
          <div className="relative w-72 max-w-full">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8" placeholder="Search company or admin…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search companies" />
          </div>
        }
      >
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="pl-4">Company</TableHead>
                <TableHead>Company Admin</TableHead>
                <TableHead className="text-right">Users</TableHead>
                <TableHead className="text-right">Leads</TableHead>
                <TableHead className="text-right">Campaigns</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading &&
                Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={8} className="px-4">
                      <Skeleton className="h-9" />
                    </TableCell>
                  </TableRow>
                ))}
              {!isLoading && !rows.length && (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                    {data?.length ? "No companies match your search." : "No companies yet. Add your first company to get started."}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((c) => (
                <TableRow key={c._id}>
                  <TableCell className="pl-4">
                    <Link href={`/users?company=${c._id}`} className="inline-flex items-center gap-2 font-medium text-slate-900 hover:text-primary">
                      <Building2 className="size-4 text-muted-foreground" /> {c.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">Added {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}</div>
                  </TableCell>
                  <TableCell>
                    {c.admin ? (
                      <>
                        <Link href={`/users/${c.admin._id}`} className="text-sm font-medium hover:text-primary">
                          {c.admin.name}
                        </Link>
                        <div className="text-xs text-muted-foreground">{c.admin.email}</div>
                      </>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => setAddAdminFor(c._id)}>
                        <UserPlus /> Add admin
                      </Button>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {c.users}
                    {c.activeUsers < c.users && <div className="text-xs text-muted-foreground">{c.users - c.activeUsers} blocked</div>}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{c.stats.leads.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.stats.campaigns.toLocaleString()}</TableCell>
                  <TableCell>
                    <UserStatusBadge active={c.active} />
                  </TableCell>
                  <TableCell className="pr-4">
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.name}`} />}>
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem render={<Link href={`/users?company=${c._id}`} />}>
                          <Users /> View users
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setAddAdminFor(c._id)}>
                          <UserPlus /> Add user
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setRenaming(c)}>
                          <Pencil /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant={c.active ? "destructive" : "default"} onClick={() => block(c)}>
                          {c.active ? <Ban /> : <UserCheck />} {c.active ? "Block company" : "Unblock company"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>
      <p className="text-xs text-muted-foreground">
        <span className="font-medium">Platform keys:</span> when on, the company falls back to your keys and sender accounts for any service it hasn&apos;t set up
        itself. Its own keys always take priority.
      </p>

      <AddCompanyDialog open={addOpen} onOpenChange={setAddOpen} />
      <RenameDialog company={renaming} onOpenChange={(o) => !o && setRenaming(null)} />
      {/* Keyed so the dialog's company field starts with the chosen company. */}
      <AddUserDialog key={addAdminFor ?? "none"} open={!!addAdminFor} onOpenChange={(o) => !o && setAddAdminFor(null)} companyId={addAdminFor ?? undefined} />
    </div>
  );
}

type CreateInput = z.input<typeof companyCreateSchema>;

function AddCompanyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const form = useForm<CreateInput, unknown, z.output<typeof companyCreateSchema>>({
    resolver: zodResolver(companyCreateSchema),
    defaultValues: { name: "", admin: { name: "", email: "", password: "" } },
  });
  const save = useMutation({
    mutationFn: (v: z.output<typeof companyCreateSchema>) => api.post("/api/companies", v),
    onSuccess: () => {
      toast.success("Company created — its admin can sign in now");
      qc.invalidateQueries({ queryKey: ["companies"] });
      qc.invalidateQueries({ queryKey: ["users"] });
      onOpenChange(false);
      form.reset();
    },
    onError: (e) => toast.error(e.message),
  });
  const e = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add company</DialogTitle>
          <DialogDescription>Creates the company and its Company Admin. The admin then adds the company&apos;s users and sets up its keys.</DialogDescription>
        </DialogHeader>
        <form id="add-company" className="grid gap-3" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate>
          <Field label="Company name" error={e.name?.message} required>
            <Input {...form.register("name")} />
          </Field>
          <div className="rounded-lg border p-3">
            <p className="mb-2 text-sm font-medium text-slate-800">Company Admin</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" error={e.admin?.name?.message} required>
                <Input {...form.register("admin.name")} />
              </Field>
              <Field label="Email" error={e.admin?.email?.message} required>
                <Input type="email" autoComplete="off" {...form.register("admin.email")} />
              </Field>
              <Field label="Temporary password" error={e.admin?.password?.message} hint="At least 10 characters. They can change it in Settings." required>
                <Input type="password" autoComplete="new-password" {...form.register("admin.password")} />
              </Field>
            </div>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="add-company" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Create company
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RenameDialog({ company, onOpenChange }: { company: CompanyRow | null; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={!!company} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename company</DialogTitle>
        </DialogHeader>
        {company && <RenameBody key={company._id} company={company} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function RenameBody({ company, onDone }: { company: CompanyRow; onDone: () => void }) {
  const [name, setName] = useState(company.name);
  const update = useUpdateCompany();
  const valid = name.trim().length >= 2;
  return (
    <>
      <Field label="Company name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button disabled={!valid || update.isPending} onClick={() => update.mutate({ id: company._id, body: { name: name.trim() } }, { onSuccess: onDone })}>
          {update.isPending && <Loader2 className="animate-spin" />} Save
        </Button>
      </DialogFooter>
    </>
  );
}
