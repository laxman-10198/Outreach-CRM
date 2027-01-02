"use client";

import { useEffect, useState } from "react";
import type { CountryCode } from "libphonenumber-js";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, MessageCircle, Play, Save } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Field } from "@/components/common/field";
import { CountryPicker } from "@/components/common/phone-input";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useEmailAccounts, useTemplates, useWhatsappAccounts } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { LEAD_STATUSES, LEAD_STATUS_META } from "@/lib/constants";
import type { LeadFilter } from "@/lib/schemas";
import { DEFAULT_PHONE_COUNTRY } from "@/lib/phone";
import { cn } from "@/lib/utils";

const formSchema = z
  .object({
    name: z.string().trim().min(2, "Give the campaign a name").max(120),
    channel: z.enum(["EMAIL", "WHATSAPP"]),
    accountId: z.string().min(1, "Pick a sender"),
    templateId: z.string().min(1, "Pick a template"),
    recipientMode: z.enum(["provided", "all", "manual"]),
    manualEntries: z.string(),
    filterStatus: z.string(),
    sendingMode: z.enum(["SEQUENTIAL", "BATCH"]),
    interval: z.number({ error: "Enter a number" }).int().min(1),
    unit: z.enum(["seconds", "minutes"]),
    batchSize: z.number({ error: "Enter a number" }).int().min(1).max(50),
    startMode: z.enum(["now", "scheduled"]),
    startAt: z.string(),
  })
  .refine((v) => v.recipientMode !== "manual" || splitEntries(v.manualEntries).length > 0, { message: "Add at least one recipient", path: ["manualEntries"] })
  .refine((v) => (v.unit === "minutes" ? v.interval * 60 : v.interval) >= 5, { message: "Minimum interval is 5 seconds", path: ["interval"] })
  .refine((v) => v.startMode === "now" || (v.startAt && new Date(v.startAt).getTime() > Date.now()), { message: "Pick a time in the future", path: ["startAt"] });
type FormValues = z.infer<typeof formSchema>;

/** One recipient per line; commas and semicolons also separate. Duplicates are dropped. */
const splitEntries = (text: string) => [...new Set(text.split(/[\n,;]+/).map((e) => e.trim()).filter(Boolean))];

export type RecipientsSource =
  | { kind: "ids"; leadIds: string[] }
  /** Resolved at submit time — e.g. Lead Search adds the selected results to the CRM first. */
  | { kind: "resolve"; count: number; resolve: () => Promise<string[]> }
  | { kind: "none" };

export function CampaignForm({ recipients, compact, defaultName, onCreated }: { recipients: RecipientsSource; compact?: boolean; defaultName?: string; onCreated?: (id: string) => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  /** Country for typed-in WhatsApp numbers that have no +code. */
  const [country, setCountry] = useState<CountryCode>(DEFAULT_PHONE_COUNTRY);
  const providedCount = recipients.kind === "ids" ? recipients.leadIds.length : recipients.kind === "resolve" ? recipients.count : 0;

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: defaultName ?? "",
      channel: "EMAIL",
      accountId: "",
      templateId: "",
      recipientMode: recipients.kind === "none" ? "manual" : "provided",
      manualEntries: "",
      filterStatus: "NEW",
      sendingMode: "SEQUENTIAL",
      interval: 20,
      unit: "seconds",
      batchSize: 5,
      startMode: "now",
      startAt: "",
    },
  });
  const { register, control, setValue, formState } = form;
  const [channel, sendingMode, interval, unit, startMode, recipientMode, accountId, manualEntries] = useWatch({
    control,
    name: ["channel", "sendingMode", "interval", "unit", "startMode", "recipientMode", "accountId", "manualEntries"],
  });
  const manualCount = splitEntries(manualEntries ?? "").length;

  const emailAccounts = useEmailAccounts();
  const waAccounts = useWhatsappAccounts();
  const templates = useTemplates(channel, true);
  const accounts =
    channel === "EMAIL"
      ? (emailAccounts.data ?? []).filter((a) => a.active).map((a) => ({ value: a._id, label: a.email }))
      : (waAccounts.data ?? []).filter((a) => a.active).map((a) => ({ value: a._id, label: `${a.name}${a.displayPhone ? ` · ${a.displayPhone}` : ""}` }));

  // Reset channel-specific picks; preselect the first sender.
  useEffect(() => {
    setValue("templateId", "");
    setValue("accountId", "");
  }, [channel, setValue]);
  useEffect(() => {
    if (!accountId && accounts.length) setValue("accountId", accounts[0].value);
  }, [accounts, accountId, setValue]);

  useEffect(() => {
    if (recipients.kind !== "none") setValue("recipientMode", "provided");
  }, [recipients.kind, setValue]);

  const create = useMutation({
    mutationFn: async ({ values, draft }: { values: FormValues; draft: boolean }) => {
      let recipientsBody: { type: "leads"; leadIds: string[] } | { type: "filter"; filter: Partial<LeadFilter> };
      if (values.recipientMode === "manual") {
        // Saves each typed address as a lead first (or matches an existing one).
        const r = await api.post<{ leadIds: string[] }>("/api/leads/quick-add", {
          channel: values.channel,
          entries: splitEntries(values.manualEntries),
          ...(values.channel === "WHATSAPP" ? { country } : {}),
        });
        recipientsBody = { type: "leads", leadIds: r.leadIds };
      } else if (values.recipientMode === "provided") {
        const ids = recipients.kind === "ids" ? recipients.leadIds : recipients.kind === "resolve" ? await recipients.resolve() : [];
        if (!ids.length) throw new Error("Select at least one lead");
        recipientsBody = { type: "leads", leadIds: ids };
      } else {
        recipientsBody = { type: "filter", filter: values.filterStatus && values.filterStatus !== "ANY" ? { status: values.filterStatus as LeadFilter["status"] } : {} };
      }
      return api.post<{ id: string; totalRecipients: number }>("/api/campaigns", {
        name: values.name,
        channel: values.channel,
        accountId: values.accountId,
        templateId: values.templateId,
        sendingMode: values.sendingMode,
        intervalSeconds: values.unit === "minutes" ? values.interval * 60 : values.interval,
        batchSize: values.batchSize,
        startMode: draft ? "draft" : values.startMode,
        startAt: values.startMode === "scheduled" && values.startAt ? new Date(values.startAt).toISOString() : undefined,
        recipients: recipientsBody,
      });
    },
    onSuccess: (r, { draft }) => {
      toast.success(`${draft ? "Draft saved" : "Campaign created"} — ${r.totalRecipients} recipient${r.totalRecipients === 1 ? "" : "s"}`);
      qc.invalidateQueries({ queryKey: ["campaigns"] });
      qc.invalidateQueries({ queryKey: ["leads"] });
      if (onCreated) onCreated(r.id);
      else router.push(`/campaigns/${r.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const submit = (draft: boolean) => form.handleSubmit((values) => create.mutate({ values, draft }));
  const seconds = unit === "minutes" ? (interval || 0) * 60 : interval || 0;
  const noSender = (channel === "EMAIL" ? emailAccounts.isSuccess : waAccounts.isSuccess) && !accounts.length;

  return (
    <form onSubmit={(e) => e.preventDefault()} className="grid gap-3.5" noValidate>
      <div className="grid grid-cols-2 gap-2">
        {(["EMAIL", "WHATSAPP"] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setValue("channel", c)}
            className={cn(
              "flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
              channel === c ? (c === "EMAIL" ? "border-[#1d4ed8] bg-[#1e40af] text-white" : "border-green-600 bg-green-600 text-white") : "bg-background text-slate-700 hover:bg-muted",
            )}
          >
            {c === "EMAIL" ? <Mail className="size-4" /> : <MessageCircle className="size-4" />}
            {c === "EMAIL" ? "Email Campaign" : "WhatsApp Campaign"}
          </button>
        ))}
      </div>

      <Field label="Campaign Name" required error={formState.errors.name?.message}>
        <Input placeholder="New York Restaurant Outreach" {...register("name")} />
      </Field>

      <Field label="Send From" required error={formState.errors.accountId?.message}>
        {noSender ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No {channel === "EMAIL" ? "email sender" : "WhatsApp number"} connected.{" "}
            <Link href={channel === "EMAIL" ? "/email" : "/whatsapp"} className="font-medium underline">
              Connect one
            </Link>
          </p>
        ) : (
          <Controller control={control} name="accountId" render={({ field }) => <SimpleSelect value={field.value} onChange={field.onChange} options={accounts} placeholder="Choose sender" />} />
        )}
      </Field>

      <Field
        label={channel === "EMAIL" ? "Email Template" : "Approved WhatsApp Template"}
        required
        error={formState.errors.templateId?.message}
        hint={templates.isSuccess && !templates.data.length ? (channel === "EMAIL" ? "Create one under Templates." : "Sync approved templates on the WhatsApp page.") : undefined}
      >
        <Controller
          control={control}
          name="templateId"
          render={({ field }) => <SimpleSelect value={field.value} onChange={field.onChange} options={(templates.data ?? []).map((t) => ({ value: t._id, label: t.name }))} placeholder="Choose template" />}
        />
      </Field>

      <Field label="Recipients">
        <Controller
          control={control}
          name="recipientMode"
          render={({ field }) => (
            <RadioGroup value={field.value} onValueChange={field.onChange} className={cn("grid grid-cols-1 gap-2", compact ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
              <label className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", field.value === "provided" && "border-primary bg-teal-50/60", recipients.kind === "none" && "opacity-50")}>
                <RadioGroupItem value="provided" disabled={recipients.kind === "none"} /> Selected Leads ({providedCount.toLocaleString()})
              </label>
              <label className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", field.value === "all" && "border-primary bg-teal-50/60")}>
                <RadioGroupItem value="all" /> Leads by status
              </label>
              <label className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", field.value === "manual" && "border-primary bg-teal-50/60")}>
                <RadioGroupItem value="manual" /> {channel === "EMAIL" ? "Enter emails" : "Enter WhatsApp numbers"}
              </label>
            </RadioGroup>
          )}
        />
        {recipientMode === "all" && (
          <Controller
            control={control}
            name="filterStatus"
            render={({ field }) => (
              <SimpleSelect
                value={field.value}
                onChange={field.onChange}
                options={[{ value: "ANY", label: "All leads (any status)" }, ...LEAD_STATUSES.filter((s) => s !== "DO_NOT_CONTACT").map((s) => ({ value: s, label: LEAD_STATUS_META[s].label }))]}
              />
            )}
          />
        )}
        {recipientMode === "manual" && (
          <div className="grid gap-1.5">
            {channel === "WHATSAPP" && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-700">Default country</span>
                <CountryPicker value={country} onChange={setCountry} label />
                <span className="text-xs text-muted-foreground">Used for numbers typed without a +code.</span>
              </div>
            )}
            <Textarea
              rows={5}
              aria-label={channel === "EMAIL" ? "Email addresses" : "WhatsApp numbers"}
              placeholder={channel === "EMAIL" ? "info@example.com\nsales@another-business.com" : "98765 43210\n+1 212 555 0147"}
              className="font-mono text-sm"
              {...register("manualEntries")}
            />
            <p className={cn("text-xs", formState.errors.manualEntries ? "text-destructive" : "text-muted-foreground")}>
              {formState.errors.manualEntries?.message ??
                `${manualCount} ${channel === "EMAIL" ? (manualCount === 1 ? "email address" : "email addresses") : manualCount === 1 ? "number" : "numbers"} · one per line, or separated by commas. ${
                  channel === "EMAIL" ? "" : "Numbers without a +code use the default country. "
                }Each one is saved as a lead before sending.`}
            </p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Do-not-contact, opted-out, and leads without a {channel === "EMAIL" ? "valid email" : "phone number"} are skipped automatically.</p>
      </Field>

      <Field label="Sending Mode">
        <Controller
          control={control}
          name="sendingMode"
          render={({ field }) => (
            <RadioGroup value={field.value} onValueChange={field.onChange} className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="SEQUENTIAL" /> One-by-one (sequential)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="BATCH" /> In batches
              </label>
            </RadioGroup>
          )}
        />
      </Field>

      <div className={cn("grid gap-3", compact ? "grid-cols-2" : "sm:grid-cols-3")}>
        <Field label="Time Gap (Interval)" required error={formState.errors.interval?.message}>
          <Input type="number" min={1} {...register("interval", { valueAsNumber: true })} />
        </Field>
        <Field label="Unit">
          <Controller
            control={control}
            name="unit"
            render={({ field }) => (
              <SimpleSelect value={field.value} onChange={field.onChange} options={[{ value: "seconds", label: "Seconds" }, { value: "minutes", label: "Minutes" }]} />
            )}
          />
        </Field>
        {sendingMode === "BATCH" && (
          <Field label="Batch size" error={formState.errors.batchSize?.message}>
            <Input type="number" min={1} max={50} {...register("batchSize", { valueAsNumber: true })} />
          </Field>
        )}
      </div>
      <p className="-mt-1.5 text-xs text-muted-foreground">
        Sends {sendingMode === "BATCH" ? `${form.getValues("batchSize")} messages` : "one message"} every {seconds >= 60 ? `${+(seconds / 60).toFixed(1)} min` : `${seconds} seconds`}, within the sender&apos;s daily limit.
      </p>

      <Field label="Start Time" error={formState.errors.startAt?.message}>
        <Controller
          control={control}
          name="startMode"
          render={({ field }) => (
            <SimpleSelect value={field.value} onChange={field.onChange} options={[{ value: "now", label: "Start Now" }, { value: "scheduled", label: "Schedule for later" }]} />
          )}
        />
        {startMode === "scheduled" && <Input type="datetime-local" {...register("startAt")} />}
      </Field>

      <div className="flex gap-2 pt-1">
        <Button type="button" size="lg" className="h-10 flex-1 bg-green-600 hover:bg-green-600/90" disabled={create.isPending} onClick={submit(false)}>
          {create.isPending ? <Loader2 className="animate-spin" /> : <Play />} {startMode === "scheduled" ? "Schedule Campaign" : "Start Campaign"}
        </Button>
        <Button type="button" size="lg" variant="outline" className="h-10" disabled={create.isPending} onClick={submit(true)}>
          <Save /> Save Draft
        </Button>
      </div>
    </form>
  );
}
