"use client";

import { PhoneInput } from "@/components/common/phone-input";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Bot, CheckCircle2, Loader2, MessageCircle, Plus, RefreshCw, Trash2, X } from "lucide-react";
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
import { useWhatsappAccounts } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { whatsappAccountSchema } from "@/lib/schemas";
import { AutoReplyDialog } from "./auto-reply-dialog";

type Employee = { _id: string; name: string; role: string; active: boolean; company?: { _id: string } | null };

const numberLabel = (a: { name: string; displayPhone?: string }) => (a.displayPhone ? `${a.name} · ${a.displayPhone}` : a.name);

export function WhatsappView() {
  const { has, isAdmin, isCompanyAdmin } = useMe();
  const qc = useQueryClient();
  const accounts = useWhatsappAccounts();
  const [open, setOpen] = useState(false);
  const [autoReplyFor, setAutoReplyFor] = useState<string | null>(null);
  const autoReplyAccount = accounts.data?.find((a) => a._id === autoReplyFor);
  const employees = useQuery({
    queryKey: ["users-min"],
    queryFn: () => api.get<{ items: Employee[] }>("/api/users").then((r) => r.items.filter((u) => u.active && u.role === "USER")),
    enabled: isAdmin,
    staleTime: 60_000,
  });
  // One to one: employee id → their number, and number id → its employee.
  const numberOf = new Map<string, string>();
  const holderOf = new Map<string, { id: string; name: string }>();
  for (const a of accounts.data ?? []) {
    for (const e of a.employees ?? []) {
      numberOf.set(e.id, a._id);
      holderOf.set(a._id, e);
    }
  }

  const refresh = () => qc.invalidateQueries({ queryKey: ["whatsapp-accounts"] });
  const assign = useMutation({
    mutationFn: ({ accountId, userId, move, replace }: { accountId: string; userId: string; move?: boolean; replace?: boolean }) =>
      api.post(`/api/whatsapp-accounts/${accountId}/employees`, { userId, move, replace }),
    onSuccess: () => (toast.success("Number assigned"), refresh()),
    onError: (e) => (toast.error(e.message), refresh()),
  });
  const unassign = useMutation({
    mutationFn: ({ accountId, userId }: { accountId: string; userId: string }) => api.del(`/api/whatsapp-accounts/${accountId}/employees/${userId}`),
    onSuccess: () => (toast.success("Number removed from the employee"), refresh()),
    onError: (e) => (toast.error(e.message), refresh()),
  });

  /** One control for assign / move / remove, from the employee's side. */
  const changeEmployeeNumber = (u: Employee, to: string) => {
    const from = numberOf.get(u._id) ?? "";
    if (to === from) return;
    const name = (id: string) => numberLabel(accounts.data?.find((a) => a._id === id) ?? { name: "this number" });
    if (!to) {
      if (confirm(`Remove ${name(from)} from ${u.name}? Its chats stay with the number.`)) unassign.mutate({ accountId: from, userId: u._id });
      return;
    }
    // A number has one employee and an employee one number: say what else changes, then do it in one step.
    const holder = holderOf.get(to);
    const steps = [holder ? `${name(to)} is taken from ${holder.name}` : "", from ? `${u.name} gives up ${name(from)}` : ""].filter(Boolean);
    if (steps.length && !confirm(`Give ${name(to)} to ${u.name}? ${steps.join(", and ")}. Chats stay with their number.`)) return;
    assign.mutate({ accountId: to, userId: u._id, move: !!from, replace: !!holder });
  };

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patch(`/api/whatsapp-accounts/${id}`, body),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/api/whatsapp-accounts/${id}`),
    onSuccess: () => (toast.success("Number removed"), refresh()),
    onError: (e) => toast.error(e.message),
  });
  const sync = useMutation({
    mutationFn: (id: string) => api.post<{ synced: number; approved: number }>(`/api/whatsapp-accounts/${id}/sync-templates`),
    onSuccess: (r) => (toast.success(`Synced ${r.synced} templates (${r.approved} approved)`), qc.invalidateQueries({ queryKey: ["templates"] })),
    onError: (e) => toast.error(e.message),
  });

  const companyEmployees = (a: { company?: string | null }) => (employees.data ?? []).filter((u) => !a.company || u.company?._id === a.company);

  return (
    <div className="space-y-5">
      <PageHeader
        title="WhatsApp"
        description="Official WhatsApp Cloud API: approved templates, delivery and read receipts, and reply tracking."
        actions={
          isCompanyAdmin && (
            <Button size="lg" className="bg-green-600 hover:bg-green-600/90" onClick={() => setOpen(true)}>
              <Plus /> Add number
            </Button>
          )
        }
      />

      <Panel title={isAdmin ? "Business phone numbers" : "Your WhatsApp number"} bodyClassName="p-0">
        {accounts.isLoading ? (
          <div className="p-4"><Skeleton className="h-16" /></div>
        ) : !accounts.data?.length ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">
            {isAdmin
              ? "No numbers yet. You'll need a phone number ID, WhatsApp Business Account ID and a permanent system-user token from Meta Business Manager."
              : "No WhatsApp number is assigned to you yet. Ask your Company Admin to assign one. Chats you already handle stay in the WhatsApp Inbox."}
          </div>
        ) : (
          <ul className="divide-y">
            {accounts.data.map((a) => {
              const free = companyEmployees(a).filter((u) => !numberOf.has(u._id));
              return (
                <li key={a._id} className="flex flex-wrap items-center gap-4 px-4 py-3">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-green-50 text-green-700">
                    <MessageCircle className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">
                      {a.name} {a.displayPhone && <span className="font-normal text-muted-foreground">· {a.displayPhone}</span>}{" "}
                      {a.assignedToMe && <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-normal text-green-700">Assigned to you</span>}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      Phone ID {a.phoneNumberId} · WABA {a.wabaId}
                      {a.status === "CONNECTED" ? <CheckCircle2 className="size-3.5 text-emerald-600" /> : <AlertCircle className="size-3.5 text-rose-600" />}
                      {a.status === "CONNECTED" ? "Connected" : "Error"}
                      {!a.active && " · Off"}
                    </p>
                    {isAdmin && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {(a.employees ?? []).length ? (
                          a.employees!.map((e) => (
                            <span key={e.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pr-1 pl-2 text-xs text-slate-700">
                              {e.name}
                              {isCompanyAdmin && (
                                <button
                                  type="button"
                                  className="rounded-full p-0.5 hover:bg-slate-200"
                                  aria-label={`Remove ${e.name} from ${a.name}`}
                                  onClick={() => confirm(`Remove ${numberLabel(a)} from ${e.name}? Its chats stay with the number.`) && unassign.mutate({ accountId: a._id, userId: e.id })}
                                >
                                  <X className="size-3" />
                                </button>
                              )}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-amber-700">No employee: its chats go to you</span>
                        )}
                        {isCompanyAdmin && !holderOf.has(a._id) && free.length > 0 && (
                          <SimpleSelect
                            className="h-7 w-44 text-xs"
                            aria-label={`Assign an employee to ${a.name}`}
                            value=""
                            onChange={(v) => v && assign.mutate({ accountId: a._id, userId: v })}
                            options={[{ value: "", label: "+ Assign an employee" }, ...free.map((u) => ({ value: u._id, label: u.name }))]}
                          />
                        )}
                      </div>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {a.sentToday ?? 0} / {a.dailyLimit} today
                  </span>
                  {(has("templates") || has("whatsapp") || has("campaigns")) && (
                    <Button variant="outline" size="sm" disabled={sync.isPending} onClick={() => sync.mutate(a._id)}>
                      {sync.isPending && sync.variables === a._id ? <Loader2 className="animate-spin" /> : <RefreshCw />} Sync templates
                    </Button>
                  )}
                  {a.canManage && isAdmin && (
                    <>
                      <Button variant="outline" size="sm" onClick={() => setAutoReplyFor(a._id)}>
                        <Bot /> Auto-reply: {a.autoReply?.enabled ? "On" : "Off"}
                      </Button>
                      <Switch checked={a.active} onCheckedChange={(v) => update.mutate({ id: a._id, body: { active: v } })} aria-label="Active" />
                      <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => confirm(`Remove ${a.name}? Its employees lose this number.`) && remove.mutate(a._id)}>
                        <Trash2 />
                      </Button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {isCompanyAdmin && !!accounts.data?.length && (
        <Panel title="Employee numbers" bodyClassName="p-0">
          {employees.isLoading ? (
            <div className="p-4"><Skeleton className="h-10" /></div>
          ) : !employees.data?.length ? (
            <div className="px-4 py-6 text-center text-sm text-muted-foreground">No employees yet. Add them under Users.</div>
          ) : (
            <ul className="divide-y">
              {employees.data.map((u) => {
                const current = numberOf.get(u._id) ?? "";
                return (
                  <li key={u._id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{u.name}</span>
                    {current ? (
                      <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-700">Assigned</span>
                    ) : (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">No number: can&apos;t send WhatsApp</span>
                    )}
                    <SimpleSelect
                      className="h-8 w-60"
                      aria-label={`WhatsApp number for ${u.name}`}
                      value={current}
                      disabled={assign.isPending || unassign.isPending}
                      onChange={(v) => changeEmployeeNumber(u, v)}
                      options={[
                        { value: "", label: "No number" },
                        ...accounts.data!
                          .filter((a) => !a.company || a.company === u.company?._id)
                          .map((a) => {
                            const h = holderOf.get(a._id);
                            return { value: a._id, label: `${numberLabel(a)}${a.active ? "" : " (off)"}${h && h.id !== u._id ? ` · ${h.name}'s` : ""}` };
                          }),
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      )}

      <div className="grid gap-3 rounded-xl border border-green-100 bg-green-50/50 p-4 text-sm text-slate-700 md:grid-cols-2 xl:grid-cols-4">
        <p>
          <span className="font-semibold">Templates.</span> Business-initiated messages must use a template approved by Meta. Create them in WhatsApp Manager, then “Sync templates”.
        </p>
        <p>
          <span className="font-semibold">24-hour window.</span> Free-text replies are only possible within 24 hours of the customer&apos;s last message.
        </p>
        <p>
          <span className="font-semibold">Employees.</span> Each number belongs to one employee, and each employee has one number. Its chats belong to the number: whoever holds it sees and answers them.
        </p>
        <p>
          <span className="font-semibold">Webhook.</span> The Super Admin sets up one webhook for the whole platform, so delivery, read receipts and replies arrive here. Your numbers must belong to the platform&apos;s Meta app.
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Messages</h2>
        <MessagesTable channel="WHATSAPP" />
      </div>

      {autoReplyAccount && <AutoReplyDialog key={autoReplyAccount._id} account={autoReplyAccount} onClose={() => setAutoReplyFor(null)} />}
      {isCompanyAdmin && <AddNumberDialog open={open} onOpenChange={setOpen} />}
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
            <Controller
              control={form.control}
              name="displayPhone"
              render={({ field }) => <PhoneInput value={field.value} onChange={field.onChange} placeholder="Filled automatically" />}
            />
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
