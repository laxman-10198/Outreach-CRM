"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Loader2, Mail, Plus, Server, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { Panel } from "@/components/common/card-section";
import { Field } from "@/components/common/field";
import { MessagesTable } from "@/components/common/messages-table";
import { PageHeader } from "@/components/common/page-header";
import { NewMessageButton } from "@/components/messages/new-message-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/common/simple-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useMe } from "@/hooks/use-me";
import { useEmailAccounts } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { smtpAccountSchema } from "@/lib/schemas";

export function EmailView() {
  const { has, isAdmin, isCompanyAdmin, isSuperAdmin } = useMe();
  const qc = useQueryClient();
  const params = useSearchParams();
  const router = useRouter();
  const accounts = useEmailAccounts();
  const [smtpOpen, setSmtpOpen] = useState(false);

  // Feedback from the Gmail OAuth redirect.
  useEffect(() => {
    const g = params.get("gmail");
    if (!g) return;
    if (g === "connected") toast.success(`Gmail connected: ${params.get("email")}`);
    else if (g === "denied") toast.error("Google access was not granted");
    else if (g === "no_client") toast.error("Add a Google OAuth client under Keys & Credentials before connecting Gmail.");
    else toast.error(params.get("message") ?? "Couldn't connect Gmail. Please try again.");
    qc.invalidateQueries({ queryKey: ["email-accounts"] });
    router.replace("/email");
  }, [params, qc, router]);

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patch(`/api/email-accounts/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["email-accounts"] }),
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/api/email-accounts/${id}`),
    onSuccess: () => (toast.success("Sender removed"), qc.invalidateQueries({ queryKey: ["email-accounts"] })),
    onError: (e) => toast.error(e.message),
  });

  const employees = useQuery({
    queryKey: ["users-min"],
    queryFn: () =>
      api
        .get<{ items: { _id: string; name: string; role: string; active: boolean; company?: { _id: string } | null }[] }>("/api/users")
        .then((r) => r.items.filter((u) => u.active && u.role === "USER")),
    enabled: isCompanyAdmin,
    staleTime: 60_000,
  });
  // Employee id → the mailbox they hold (one each).
  const mailboxOf = new Map((accounts.data ?? []).filter((a) => a.assignee).map((a) => [a.assignee!.id, a]));
  const assign = useMutation({
    mutationFn: ({ id, userId, move, replace }: { id: string; userId: string | null; move?: boolean; replace?: boolean }) =>
      api.put(`/api/email-accounts/${id}/assignee`, { userId, move, replace }),
    onSuccess: () => (toast.success("Mailbox assignment saved"), qc.invalidateQueries({ queryKey: ["email-accounts"] })),
    onError: (e) => (toast.error(e.message), qc.invalidateQueries({ queryKey: ["email-accounts"] })),
  });
  /** Gives mailbox `a` to `userId` (or takes it away), saying first what else changes. */
  const changeAssignee = (a: { _id: string; email: string; assignee?: { id: string; name: string } | null }, userId: string) => {
    if ((a.assignee?.id ?? "") === userId) return;
    if (!userId) {
      if (confirm(`Take ${a.email} away from ${a.assignee?.name}? Its mail stays with the mailbox.`)) assign.mutate({ id: a._id, userId: null });
      return;
    }
    const other = mailboxOf.get(userId);
    const name = employees.data?.find((u) => u._id === userId)?.name ?? "this employee";
    const steps = [a.assignee ? `it is taken from ${a.assignee.name}` : "", other ? `${name} gives up ${other.email}` : ""].filter(Boolean);
    if (steps.length && !confirm(`Give ${a.email} to ${name}? ${steps.join(", and ")}. Mail stays with its mailbox.`)) return;
    assign.mutate({ id: a._id, userId, move: !!other, replace: !!a.assignee });
  };

  // Each company connects its own senders; the Super Admin only oversees them. An employee connects at most one.
  const canAdd = has("email") && !isSuperAdmin && (isAdmin || (accounts.isSuccess && accounts.data.length === 0));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Email"
        description="Send from Gmail (OAuth 2.0) or your own domain via SMTP. Credentials are encrypted at rest."
        actions={
          <>
          <NewMessageButton channel="EMAIL" className="order-last" />
          {canAdd && (
            <>
              {/* Full navigation on purpose: the API route redirects to Google's consent screen. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/api/email-accounts/gmail/connect" className="inline-flex h-9 items-center gap-2 rounded-lg border bg-white px-3 text-sm font-medium hover:bg-muted">
                <GoogleIcon /> Connect Gmail
              </a>
              <Button size="lg" onClick={() => setSmtpOpen(true)}>
                <Plus /> Custom domain (SMTP)
              </Button>
            </>
          )}
          </>
        }
      />

      <Panel title="Sender accounts" bodyClassName="p-0">
        {accounts.isLoading ? (
          <div className="p-4"><Skeleton className="h-16" /></div>
        ) : !accounts.data?.length ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">
            {isAdmin ? (
              <>No mailboxes yet. Connect Gmail, or add a custom-domain address like <span className="font-medium text-slate-700">sales@yourcompany.com</span> over SMTP, then assign it to an employee.</>
            ) : (
              "No mailbox is assigned to you yet. Connect your own Gmail or SMTP mailbox above, or ask your Company Admin to assign one."
            )}
          </div>
        ) : (
          <ul className="divide-y">
            {accounts.data.map((a) => (
              <li key={a._id} className="flex flex-wrap items-center gap-4 px-4 py-3">
                <span className={`flex size-10 items-center justify-center rounded-lg ${a.type === "GMAIL" ? "bg-red-50" : "bg-sky-50 text-sky-700"}`}>{a.type === "GMAIL" ? <GoogleIcon /> : <Server className="size-5" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium text-slate-900">
                    {a.email}
                    {a.assignedToMe ? (
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-normal text-sky-700">Your mailbox</span>
                    ) : isAdmin && !isCompanyAdmin ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-600">{a.assignee?.name ?? "No employee"}</span>
                    ) : null}
                  </p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {a.type === "GMAIL" ? "Gmail API · OAuth 2.0" : "SMTP"} · {a.displayName ?? "No display name"}
                    {a.status === "CONNECTED" ? <CheckCircle2 className="size-3.5 text-emerald-600" /> : <AlertCircle className="size-3.5 text-rose-600" />}
                  </p>
                  {a.lastError && <p className="text-xs text-rose-700">{a.lastError}</p>}
                  {a.active && a.inbox?.enabled !== false && a.inbox?.error && <p className="text-xs text-amber-700">Replies: {a.inbox.error}</p>}
                </div>
                <div className="w-44">
                  <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                    <span>Sent today</span>
                    <span className="tabular-nums">{a.sentToday ?? 0} / {a.dailyLimit}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, ((a.sentToday ?? 0) / a.dailyLimit) * 100)}%` }} />
                  </div>
                </div>
                {a.canManage && (
                  <div className="flex items-center gap-3">
                    {isCompanyAdmin && (
                      <SimpleSelect
                        className="h-8 w-52"
                        aria-label={`Employee for ${a.email}`}
                        value={a.assignee?.id ?? ""}
                        disabled={assign.isPending}
                        onChange={(v) => changeAssignee(a, v)}
                        options={[
                          { value: "", label: "No employee" },
                          ...(employees.data ?? [])
                            .filter((u) => !a.company || u.company?._id === a.company)
                            .map((u) => {
                              const other = mailboxOf.get(u._id);
                              return { value: u._id, label: `${u.name}${other && other._id !== a._id ? ` (has ${other.email})` : ""}` };
                            }),
                        ]}
                      />
                    )}
                    <label className="flex items-center gap-2 text-sm">
                      Daily limit
                      <Input
                        type="number"
                        className="h-8 w-20"
                        defaultValue={a.dailyLimit}
                        min={1}
                        onBlur={(e) => Number(e.target.value) !== a.dailyLimit && update.mutate({ id: a._id, body: { dailyLimit: Number(e.target.value) } })}
                      />
                    </label>
                    {a.inbox?.enabled !== false && (
                      <label className="flex items-center gap-2 text-sm" title="What this mailbox brings into the Inbox">
                        Inbox shows
                        <SimpleSelect
                          className="h-8 w-40"
                          value={a.inbox?.scope === "LEADS" ? "LEADS" : "ALL"}
                          onChange={(v) => update.mutate({ id: a._id, body: { inboxScope: v } })}
                          options={[
                            { value: "ALL", label: "All mail" },
                            { value: "LEADS", label: "Lead replies only" },
                          ]}
                        />
                      </label>
                    )}
                    <label className="flex items-center gap-2 text-sm" title="Bring this mailbox's mail into the Inbox">
                      Read mail
                      <Switch checked={a.inbox?.enabled !== false} onCheckedChange={(v) => update.mutate({ id: a._id, body: { inboxEnabled: v } })} aria-label="Read mail" />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      Active
                      <Switch checked={a.active} onCheckedChange={(v) => update.mutate({ id: a._id, body: { active: v } })} aria-label="Active" />
                    </label>
                    <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => confirm(`Remove ${a.email}?`) && remove.mutate(a._id)}>
                      <Trash2 />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <p className="-mt-2 text-xs text-muted-foreground">
        Keep daily limits at or below your provider&apos;s (Gmail ≈ 500/day, Google Workspace ≈ 2,000/day). Campaigns pause until the next day when a limit is reached.
      </p>

      <div>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-slate-900">
          <Mail className="size-5" /> Sent emails
        </h2>
        <MessagesTable channel="EMAIL" />
      </div>

      <SmtpDialog open={smtpOpen} onOpenChange={setSmtpOpen} />
    </div>
  );
}

type SmtpForm = z.input<typeof smtpAccountSchema>;

function SmtpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const form = useForm<SmtpForm>({ resolver: zodResolver(smtpAccountSchema), defaultValues: { email: "", host: "", port: 465, secure: true, username: "", password: "", dailyLimit: 500 } });
  const save = useMutation({
    mutationFn: (v: SmtpForm) => api.post<{ imapHost: string; imapError: string | null }>("/api/email-accounts", v),
    onSuccess: (r) => {
      toast.success("SMTP sender verified and saved");
      if (r.imapError) {
        toast.warning(`Sending works, but lead replies can't be read from ${r.imapHost}: ${r.imapError}. Check the IMAP server below, or that IMAP is turned on for this mailbox.`, { duration: 12000 });
      }
      qc.invalidateQueries({ queryKey: ["email-accounts"] });
      onOpenChange(false);
      form.reset();
    },
    onError: (e) => toast.error(e.message),
  });
  const e = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Custom domain email (SMTP)</DialogTitle>
          <DialogDescription>Works with Google Workspace, Microsoft 365, Zoho, Amazon SES, SendGrid, Mailgun and others. We test the connection before saving.</DialogDescription>
        </DialogHeader>
        <form id="smtp" className="grid gap-3 sm:grid-cols-2" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate>
          <Field label="From address" required error={e.email?.message} className="sm:col-span-2">
            <Input placeholder="sales@yourcompany.com" {...form.register("email")} />
          </Field>
          <Field label="Display name" error={e.displayName?.message}>
            <Input placeholder="Sales Team" {...form.register("displayName")} />
          </Field>
          <Field label="Reply-to" error={e.replyTo?.message}>
            <Input placeholder="Optional" {...form.register("replyTo")} />
          </Field>
          <Field label="SMTP host" required error={e.host?.message}>
            <Input placeholder="smtp.yourprovider.com" {...form.register("host")} />
          </Field>
          <Field label="Port" required error={e.port?.message}>
            <Input type="number" {...form.register("port", { valueAsNumber: true })} />
          </Field>
          <Field label="Username" required error={e.username?.message}>
            <Input autoComplete="off" {...form.register("username")} />
          </Field>
          <Field label="Password / API key" required error={e.password?.message}>
            <Input type="password" autoComplete="new-password" {...form.register("password")} />
          </Field>
          <Field label="Daily limit" error={e.dailyLimit?.message}>
            <Input type="number" {...form.register("dailyLimit", { valueAsNumber: true })} />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" {...form.register("secure")} className="accent-[var(--primary)]" /> Use SSL/TLS (port 465)
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Lead replies are read into the Inbox over IMAP with the same username and password. Leave these empty to use the usual server (smtp.… → imap.…, port 993; e.g. imap.titan.email, imap.secureserver.net).
          </p>
          <Field label="IMAP server" error={e.imapHost?.message}>
            <Input placeholder="Automatic" {...form.register("imapHost")} />
          </Field>
          <Field label="IMAP port" error={e.imapPort?.message}>
            <Input type="number" placeholder="993" {...form.register("imapPort", { setValueAs: (v) => (v === "" ? undefined : Number(v)) })} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="smtp" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Test &amp; save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-4" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

