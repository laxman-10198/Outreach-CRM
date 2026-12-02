"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { CheckCircle2, Copy, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { Panel } from "@/components/common/card-section";
import { Field } from "@/components/common/field";
import { PageHeader } from "@/components/common/page-header";
import { Pagination } from "@/components/common/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { FEATURE_META, ROLE_LABEL } from "@/lib/constants";
import { changePasswordSchema } from "@/lib/schemas";
import type { Paginated } from "@/lib/types";

export function SettingsView() {
  const { me, can, isSuperAdmin } = useMe();
  return (
    <div className="space-y-5">
      <PageHeader title="Settings" description={isSuperAdmin ? "Your account, integrations and the audit trail." : "Your account and password."} />
      <Tabs defaultValue="account">
        <TabsList>
          <TabsTrigger value="account">Account</TabsTrigger>
          {can("SUPER_ADMIN") && <TabsTrigger value="integrations">Integrations</TabsTrigger>}
          {can("SUPER_ADMIN") && <TabsTrigger value="audit">Audit log</TabsTrigger>}
        </TabsList>
        <TabsContent value="account" className="mt-4 grid gap-5 lg:grid-cols-2">
          <Panel title="Profile">
            <dl className="grid grid-cols-[6rem_1fr] gap-2 text-sm">
              <dt className="text-muted-foreground">Name</dt>
              <dd>{me?.name}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd>{me?.email}</dd>
              <dt className="text-muted-foreground">Role</dt>
              <dd>{me ? ROLE_LABEL[me.role] : ""}</dd>
              <dt className="text-muted-foreground">Features</dt>
              <dd className="flex flex-wrap gap-1.5">
                {isSuperAdmin ? (
                  <span className="text-muted-foreground">All features</span>
                ) : me?.features.length ? (
                  me.features.map((f) => (
                    <span key={f} className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 ring-1 ring-teal-100">
                      {FEATURE_META[f].label}
                    </span>
                  ))
                ) : (
                  <span className="text-muted-foreground">None yet — ask your Super Admin</span>
                )}
              </dd>
            </dl>
          </Panel>
          <ChangePassword />
        </TabsContent>
        {can("SUPER_ADMIN") && (
          <>
            <TabsContent value="integrations" className="mt-4">
              <Integrations />
            </TabsContent>
            <TabsContent value="audit" className="mt-4">
              <AuditLog />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}

function ChangePassword() {
  const form = useForm<z.infer<typeof changePasswordSchema>>({ resolver: zodResolver(changePasswordSchema), defaultValues: { currentPassword: "", newPassword: "" } });
  const save = useMutation({
    mutationFn: (v: z.infer<typeof changePasswordSchema>) => api.post("/api/auth/password", v),
    onSuccess: () => (toast.success("Password changed. Other sessions were signed out."), form.reset()),
    onError: (e) => toast.error(e.message),
  });
  return (
    <Panel title="Change password">
      <form className="grid gap-3" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate>
        <Field label="Current password" error={form.formState.errors.currentPassword?.message}>
          <Input type="password" autoComplete="current-password" {...form.register("currentPassword")} />
        </Field>
        <Field label="New password" error={form.formState.errors.newPassword?.message} hint="At least 10 characters">
          <Input type="password" autoComplete="new-password" {...form.register("newPassword")} />
        </Field>
        <Button type="submit" className="w-fit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" />} Update password
        </Button>
      </form>
    </Panel>
  );
}

type IntegrationStatus = {
  googlePlaces: boolean;
  gmailOAuth: boolean;
  whatsappWebhook: boolean;
  emailWebhook: boolean;
  emailEnrichment: boolean;
  gmailReplyTracking: boolean;
  webhookUrls: { whatsapp: string; email: string; gmailRedirect: string };
};

function Integrations() {
  const { data } = useQuery({ queryKey: ["integrations"], queryFn: () => api.get<IntegrationStatus>("/api/settings/integrations") });
  if (!data) return null;
  const rows: { label: string; ok: boolean; env: string; note: string }[] = [
    { label: "Google Places API (New)", ok: data.googlePlaces, env: "Keys & Credentials", note: "Business search, location autocomplete, photos" },
    { label: "Gmail OAuth 2.0", ok: data.gmailOAuth, env: "Keys & Credentials", note: "Connect Gmail senders" },
    { label: "Gmail reply tracking", ok: data.gmailReplyTracking, env: "GMAIL_REPLY_TRACKING=true", note: "Needs the gmail.metadata scope" },
    { label: "WhatsApp webhooks", ok: data.whatsappWebhook, env: "Keys & Credentials", note: "Delivery, read and reply tracking" },
    { label: "Email provider webhook", ok: data.emailWebhook, env: "Keys & Credentials", note: "Delivered / bounced / complaint events" },
    { label: "Website email discovery", ok: data.emailEnrichment, env: "ENABLE_EMAIL_ENRICHMENT", note: "Finds public contact emails on business websites" },
  ];
  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success("Copied"));
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Panel title="Status" bodyClassName="p-0">
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.label} className="flex items-start gap-3 px-4 py-3">
              {r.ok ? <CheckCircle2 className="mt-0.5 size-5 text-emerald-600" /> : <XCircle className="mt-0.5 size-5 text-slate-300" />}
              <div>
                <p className="text-sm font-medium text-slate-800">{r.label}</p>
                <p className="text-xs text-muted-foreground">{r.note} · <code>{r.env}</code></p>
              </div>
            </li>
          ))}
        </ul>
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">API keys are managed under <a href="/credentials" className="font-medium text-primary hover:underline">Keys &amp; Credentials</a> (stored encrypted). Secrets are never sent to the browser.</p>
      </Panel>
      <Panel title="URLs to register">
        <div className="grid gap-3 text-sm">
          {[
            { label: "Google OAuth redirect URI", value: data.webhookUrls.gmailRedirect },
            { label: "WhatsApp webhook (callback URL)", value: data.webhookUrls.whatsapp },
            { label: "Email events webhook", value: data.webhookUrls.email },
          ].map((u) => (
            <div key={u.label}>
              <p className="mb-1 text-xs font-medium text-slate-600">{u.label}</p>
              <div className="flex gap-2">
                <code className="flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">{u.value}</code>
                <Button size="icon-sm" variant="outline" onClick={() => copy(u.value)} aria-label="Copy"><Copy /></Button>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

type AuditRow = { _id: string; action: string; resource?: string; resourceId?: string; ip?: string; createdAt: string; user?: { name: string; email: string }; meta?: Record<string, unknown> };

function AuditLog() {
  const [page, setPage] = useState(1);
  const { data } = useQuery({ queryKey: ["audit", page], queryFn: () => api.get<Paginated<AuditRow>>(`/api/audit-logs?page=${page}`), placeholderData: keepPreviousData });
  return (
    <Panel title="Audit log" bodyClassName="p-0">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="pl-4">When</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Details</TableHead>
              <TableHead>IP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.items.map((a) => (
              <TableRow key={a._id}>
                <TableCell className="pl-4 whitespace-nowrap text-muted-foreground">{format(new Date(a.createdAt), "PP p")}</TableCell>
                <TableCell>{a.user?.name ?? "—"}</TableCell>
                <TableCell><code className="text-xs">{a.action}</code></TableCell>
                <TableCell className="max-w-md truncate text-xs text-muted-foreground" title={a.meta ? JSON.stringify(a.meta) : undefined}>{a.meta ? JSON.stringify(a.meta) : (a.resourceId ?? "")}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{a.ip}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="border-t px-3">
        <Pagination page={page} pageSize={data?.pageSize ?? 30} total={data?.total ?? 0} onPage={setPage} />
      </div>
    </Panel>
  );
}
