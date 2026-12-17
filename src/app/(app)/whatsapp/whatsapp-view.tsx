"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Loader2, MessageCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { Panel } from "@/components/common/card-section";
import { Field } from "@/components/common/field";
import { MessagesTable } from "@/components/common/messages-table";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { SimpleSelect } from "@/components/common/simple-select";
import { useMe } from "@/hooks/use-me";
import { OwnerTag } from "@/components/common/owner-tag";
import { AccountAccessButton } from "@/components/common/account-access";
import { useWhatsappAccounts } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { whatsappAccountSchema } from "@/lib/schemas";

export function WhatsappView() {
  const { me, has, isAdmin, isSuperAdmin } = useMe();
  const qc = useQueryClient();
  const accounts = useWhatsappAccounts();
  const [open, setOpen] = useState(false);
  const employees = useQuery({
    queryKey: ["users-min"],
    queryFn: () => api.get<{ items: { _id: string; name: string; role: string; active: boolean; company?: { _id: string } | null }[] }>("/api/users").then((r) => r.items.filter((u) => u.active && u.role !== "SUPER_ADMIN")),
    enabled: isAdmin,
    staleTime: 60_000,
  });
  const assign = useMutation({
    mutationFn: ({ id, userId }: { id: string; userId: string | null }) => api.put(`/api/whatsapp-accounts/${id}/assign`, { userId }),
    onSuccess: () => (toast.success("Number assignment saved"), qc.invalidateQueries({ queryKey: ["whatsapp-accounts"] })),
    onError: (e) => toast.error(e.message),
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patch(`/api/whatsapp-accounts/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["whatsapp-accounts"] }),
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/api/whatsapp-accounts/${id}`),
    onSuccess: () => (toast.success("Number removed"), qc.invalidateQueries({ queryKey: ["whatsapp-accounts"] })),
    onError: (e) => toast.error(e.message),
  });
  const sync = useMutation({
    mutationFn: (id: string) => api.post<{ synced: number; approved: number }>(`/api/whatsapp-accounts/${id}/sync-templates`),
    onSuccess: (r) => (toast.success(`Synced ${r.synced} templates (${r.approved} approved)`), qc.invalidateQueries({ queryKey: ["templates"] })),
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="WhatsApp"
        description="Official WhatsApp Cloud API: approved templates, delivery and read receipts, and reply tracking."
        actions={
          has("whatsapp") && !isSuperAdmin && (
            <Button size="lg" className="bg-green-600 hover:bg-green-600/90" onClick={() => setOpen(true)}>
              <Plus /> Add number
            </Button>
          )
        }
      />

      <Panel title="Business phone numbers" bodyClassName="p-0">
        {accounts.isLoading ? (
          <div className="p-4"><Skeleton className="h-16" /></div>
        ) : !accounts.data?.length ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">
            No numbers yet. You&apos;ll need a phone number ID, WhatsApp Business Account ID and a permanent system-user token from Meta Business Manager.
          </div>
        ) : (
          <ul className="divide-y">
            {accounts.data.map((a) => (
              <li key={a._id} className="flex flex-wrap items-center gap-4 px-4 py-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-green-50 text-green-700">
                  <MessageCircle className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">
                    {a.name} {a.displayPhone && <span className="font-normal text-muted-foreground">· {a.displayPhone}</span>}{" "}
                    <OwnerTag shared={a.shared} mine={a.mine} admin={isAdmin} />
                  </p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    Phone ID {a.phoneNumberId} · WABA {a.wabaId}
                    {a.status === "CONNECTED" ? <CheckCircle2 className="size-3.5 text-emerald-600" /> : <AlertCircle className="size-3.5 text-rose-600" />}
                  </p>
                </div>
                {isAdmin && a.shareable ? (
                  <SimpleSelect
                    className="h-8 w-48"
                    aria-label={`Employee assigned to ${a.name}`}
                    value={a.assignedUser ?? ""}
                    onChange={(v) => assign.mutate({ id: a._id, userId: v || null })}
                    options={[
                      { value: "", label: "Not assigned" },
                      ...(employees.data ?? []).filter((u) => !a.company || u.company?._id === a.company).map((u) => ({ value: u._id, label: `Assigned: ${u.name}` })),
                    ]}
                  />
                ) : a.assignedUser && a.assignedUser === me?.id ? (
                  <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-700">Assigned to you</span>
                ) : null}
                <span className="text-xs text-muted-foreground tabular-nums">
                  {a.sentToday ?? 0} / {a.dailyLimit} today
                </span>
                {(has("templates") || has("whatsapp") || has("campaigns")) && (
                  <Button variant="outline" size="sm" disabled={sync.isPending} onClick={() => sync.mutate(a._id)}>
                    {sync.isPending && sync.variables === a._id ? <Loader2 className="animate-spin" /> : <RefreshCw />} Sync templates
                  </Button>
                )}
                {a.canManage && (
                  <>
                    {a.shareable && isAdmin && <AccountAccessButton kind="whatsapp" account={a} label={a.displayPhone ? `${a.name} (${a.displayPhone})` : a.name} />}
                    <Switch checked={a.active} onCheckedChange={(v) => update.mutate({ id: a._id, body: { active: v } })} aria-label="Active" />
                    <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => confirm(`Remove ${a.name}?`) && remove.mutate(a._id)}>
                      <Trash2 />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-3 rounded-xl border border-green-100 bg-green-50/50 p-4 text-sm text-slate-700 md:grid-cols-2 xl:grid-cols-4">
        <p>
          <span className="font-semibold">Templates.</span> Business-initiated messages must use a template approved by Meta. Create them in WhatsApp Manager, then “Sync templates”.
        </p>
        <p>
          <span className="font-semibold">24-hour window.</span> Free-text replies are only possible within 24 hours of the customer&apos;s last message.
        </p>
        <p>
          <span className="font-semibold">Employees.</span> Assign each number to an employee: new chats on it go to them, and it&apos;s their default sender. Chats always reply from their own number.
        </p>
        <p>
          <span className="font-semibold">Webhooks.</span> Point your Meta app webhook at <code className="rounded bg-white px-1">/api/webhooks/whatsapp</code> and subscribe to “messages”. See Keys &amp; Credentials.
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Messages</h2>
        <MessagesTable channel="WHATSAPP" />
      </div>

      <AddNumberDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}

type WaForm = z.input<typeof whatsappAccountSchema>;

function AddNumberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const form = useForm<WaForm>({ resolver: zodResolver(whatsappAccountSchema), defaultValues: { name: "", phoneNumberId: "", wabaId: "", accessToken: "", dailyLimit: 250 } });
  const save = useMutation({
    mutationFn: (v: WaForm) => api.post("/api/whatsapp-accounts", v),
    onSuccess: () => {
      toast.success("WhatsApp number verified and saved");
      qc.invalidateQueries({ queryKey: ["whatsapp-accounts"] });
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
          <DialogTitle>Add WhatsApp Cloud API number</DialogTitle>
          <DialogDescription>Find these in Meta Business Manager → WhatsApp → API Setup. The token is encrypted and never shown again.</DialogDescription>
        </DialogHeader>
        <form id="wa" className="grid gap-3 sm:grid-cols-2" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate>
          <Field label="Name" required error={e.name?.message}>
            <Input placeholder="Sales WhatsApp" {...form.register("name")} />
          </Field>
          <Field label="Display phone" error={e.displayPhone?.message}>
            <Input placeholder="Filled automatically" {...form.register("displayPhone")} />
          </Field>
          <Field label="Phone number ID" required error={e.phoneNumberId?.message}>
            <Input {...form.register("phoneNumberId")} />
          </Field>
          <Field label="WhatsApp Business Account ID" required error={e.wabaId?.message}>
            <Input {...form.register("wabaId")} />
          </Field>
          <Field label="Permanent access token" required error={e.accessToken?.message} className="sm:col-span-2">
            <Input type="password" autoComplete="off" {...form.register("accessToken")} />
          </Field>
          <Field label="Daily limit" hint="Keep at or below your Meta messaging tier" error={e.dailyLimit?.message}>
            <Input type="number" {...form.register("dailyLimit", { valueAsNumber: true })} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="wa" disabled={save.isPending} className="bg-green-600 hover:bg-green-600/90">
            {save.isPending && <Loader2 className="animate-spin" />} Verify &amp; save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
