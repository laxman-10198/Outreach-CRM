"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { BookOpen, CheckCircle2, ChevronDown, Copy, ExternalLink, Eye, EyeOff, KeyRound, Loader2, Mail, MessageCircle, RefreshCw, ShieldCheck, Trash2, UserRound, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/common/card-section";
import { Field } from "@/components/common/field";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { useEmailAccounts, useWhatsappAccounts } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { CREDENTIAL_META, SENDER_GUIDES, type CredentialField, type SetupGuide } from "@/lib/constants";
import type { CredentialStatusRow } from "@/lib/types";
import { cn } from "@/lib/utils";

export function CredentialsView() {
  const { me, isSuperAdmin, isCompanyAdmin, has } = useMe();
  const { data, isLoading } = useQuery({
    queryKey: ["credentials"],
    queryFn: () => api.get<{ items: CredentialStatusRow[] }>("/api/credentials").then((r) => r.items),
  });
  const own = me?.credentialMode === "OWN";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Keys & Credentials"
        description={
          isSuperAdmin
            ? "System service keys (Google Maps / Places…) and the WhatsApp webhook, used across the whole platform. Gmail, WhatsApp numbers and email are set up by each company. Stored encrypted; never shown again in full."
            : isCompanyAdmin
              ? `${me?.companyName ?? "Your company"}'s own channels for messaging leads: WhatsApp numbers, Gmail inboxes and email from your company's domain. Lead Search is provided by the platform — no key needed. Stored encrypted; never shown again in full.`
              : "API keys and sender accounts your services run on. Stored encrypted; never shown again in full."
        }
      />

      {me?.role === "USER" && <ModeBanner own={own} />}
      {isSuperAdmin && <SystemEmailChoice />}

      {/* Two independent columns (1st, 3rd… left; 2nd, 4th… right) so a short card isn't stretched to its tall neighbour
          and the next card sits right under it. */}
      {isLoading ? (
        <div className="grid gap-5 xl:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : data?.length ? (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {[0, 1].map((col) => (
            <div key={col} className="grid gap-5">
              {data
                .filter((_, i) => i % 2 === col)
                .map((row) => (
                  <CredentialCard key={row.provider} row={row} level={isSuperAdmin ? "PLATFORM" : isCompanyAdmin ? "COMPANY" : "USER"} own={own} />
                ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No services that need a key are enabled for your account.</p>
      )}

      {!isSuperAdmin && (has("email") || has("whatsapp")) && <SendingAccounts level={isCompanyAdmin ? "COMPANY" : "USER"} own={own} />}
      {isCompanyAdmin && <UrlsToRegister />}
    </div>
  );
}

type SystemEmailState = { chosen: "smtp" | "msg91" | null; inUse: "smtp" | "msg91" | null; ready: { smtp: boolean; msg91: boolean } };

const SYSTEM_EMAIL_OPTIONS = [
  { id: "smtp", title: "Own SMTP mailbox", hint: "Your domain mailbox (GoDaddy / Titan, Google Workspace…). Fill in the System email card below." },
  { id: "msg91", title: "MSG91", hint: "MSG91 email templates. Fill in the MSG91 card below and verify your sending domain there." },
] as const;

/** Super Admin: pick which service sends password-reset codes and invoices. Falls back to the other one if the chosen one isn't set up. */
function SystemEmailChoice() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["system-email"], queryFn: () => api.get<SystemEmailState>("/api/settings/system-email") });
  const save = useMutation({
    mutationFn: (provider: "smtp" | "msg91") => api.put("/api/settings/system-email", { provider }),
    onSuccess: () => {
      toast.success("Saved — system emails will use this service");
      qc.invalidateQueries({ queryKey: ["system-email"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!data) return <Skeleton className="h-32" />;
  const selected = data.chosen ?? data.inUse;
  const name = (p: "smtp" | "msg91") => (p === "smtp" ? "own SMTP mailbox" : "MSG91");

  return (
    <Panel>
      <div className="space-y-3 p-5">
        <div className="flex items-start gap-3">
          <Mail className="mt-0.5 size-5 text-primary" />
          <div>
            <p className="font-semibold">Send system emails with</p>
            <p className="text-sm text-muted-foreground">Password-reset codes, bills, receipts and payment reminders.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {SYSTEM_EMAIL_OPTIONS.map((o) => {
            const active = selected === o.id;
            return (
              <button
                key={o.id}
                type="button"
                disabled={save.isPending}
                onClick={() => !active && save.mutate(o.id)}
                className={cn(
                  "rounded-lg border p-3 text-left transition-colors",
                  active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium">
                    <span className={cn("size-3.5 rounded-full border-2", active ? "border-primary bg-primary" : "border-muted-foreground/40")} />
                    {o.title}
                  </span>
                  {data.ready[o.id] ? (
                    <span className="flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 className="size-3.5" /> Set up</span>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground"><XCircle className="size-3.5" /> Not set up</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{o.hint}</p>
              </button>
            );
          })}
        </div>
        <p className="text-sm">
          {data.inUse ? (
            <>
              Sending now with <span className="font-semibold">{name(data.inUse)}</span>
              {data.chosen && data.chosen !== data.inUse && <span className="text-amber-700"> — {name(data.chosen)} isn&apos;t set up yet, so the other one is used.</span>}
            </>
          ) : (
            <span className="text-amber-700">Neither service is set up, so password-reset codes and bills can&apos;t be emailed yet.</span>
          )}
        </p>
      </div>
    </Panel>
  );
}

function ModeBanner({ own }: { own: boolean }) {
  return own ? (
    <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <UserRound className="mt-0.5 size-5 shrink-0" />
      <p>
        <span className="font-semibold">Your Company Admin has set you up to use your own keys.</span> Add a key below for each service you want to use. Until
        you do, that service stays unavailable. Email and WhatsApp also need your own sender accounts.
      </p>
    </div>
  ) : (
    <div className="flex gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
      <ShieldCheck className="mt-0.5 size-5 shrink-0" />
      <p>
        <span className="font-semibold">You&apos;re using your company&apos;s keys.</span> If your Company Admin has set a key, it&apos;s used. A key you add here
        is used only when they haven&apos;t set one.
      </p>
    </div>
  );
}

type Level = "PLATFORM" | "COMPANY" | "USER";

const SOURCE_LABEL: Record<NonNullable<CredentialStatusRow["active"]>, string> = {
  platform: "Using platform key",
  env: "Using server .env key",
  company: "Using company key",
  user: "Using your key",
};

function CredentialCard({ row, level, own }: { row: CredentialStatusRow; level: Level; own: boolean }) {
  const meta = CREDENTIAL_META[row.provider];
  const qc = useQueryClient();
  const scope = level;
  const superAdmin = level === "PLATFORM";
  const saved = level === "PLATFORM" ? row.platform : level === "COMPANY" ? row.company : row.mine;
  const [values, setValues] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const showForm = editing || !saved.set;

  const done = () => {
    qc.invalidateQueries({ queryKey: ["credentials"] });
    qc.invalidateQueries({ queryKey: ["system-email"] });
  };
  const save = useMutation({
    mutationFn: () => api.put(`/api/credentials/${row.provider}`, { scope, values }),
    onSuccess: () => (toast.success(`${meta.label} saved`), setValues({}), setEditing(false), done()),
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => api.del(`/api/credentials/${row.provider}?scope=${scope}`),
    onSuccess: () => (toast.success(`${meta.label} removed`), done()),
    onError: (e) => toast.error(e.message),
  });

  // A user's own key is only a fallback while the company's key applies.
  const shadowed = level === "USER" && !own && row.mine.set && row.active !== "user" && row.active !== null;
  const missingRequired = meta.fields.some((f) => !f.optional && !saved.set && !values[f.key]?.trim());

  return (
    <Panel
      title={meta.label}
      icon={<KeyRound className="size-4 text-teal-700" />}
      actions={<StatusPill active={row.active} />}
    >
      <p className="text-sm text-muted-foreground">
        {meta.description}
        {meta.level === "PLATFORM" && " Platform-wide setting."}
      </p>
      {meta.guide && <GuideToggle guide={meta.guide} title="How to get these keys" className="mt-3" />}

      {superAdmin && row.provider === "whatsapp_webhook" && <WhatsappWebhookTools saved={row.platform.set} />}

      {superAdmin && row.env && !row.platform.set && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Currently read from the server&apos;s <code>.env</code> file. Save a key here to manage it from the app instead — it takes priority.
        </p>
      )}
      {shadowed && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Your key is saved but not in use, because your company&apos;s key takes priority. It&apos;s used automatically if theirs is removed.
        </p>
      )}

      {saved.set && !showForm && (
        <div className="mt-4 space-y-3">
          <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
            {meta.fields.map((f) => (
              <div key={f.key} className="contents">
                <dt className="text-muted-foreground">{f.label}</dt>
                <dd className="truncate font-mono text-[13px]">{saved.hints?.[f.key] ?? "XXXXXXXX"}</dd>
              </div>
            ))}
          </dl>
          {saved.updatedAt && <p className="text-xs text-muted-foreground">Updated {formatDistanceToNow(new Date(saved.updatedAt), { addSuffix: true })}</p>}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setEditing(true)}>
              Change key
            </Button>
            <Button
              variant="ghost"
              className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              disabled={remove.isPending}
              onClick={() =>
                confirm(
                  `Remove ${meta.label}?${
                    level === "PLATFORM"
                      ? " Every company loses access to this service until a new key is added."
                      : level === "COMPANY"
                        ? " Your users will lose access to this service unless they have their own key."
                        : ""
                  }`,
                ) && remove.mutate()
              }
            >
              {remove.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Remove
            </Button>
          </div>
        </div>
      )}

      {showForm && (
        <form
          className="mt-4 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          {meta.fields.map((f) => (
            <SecretField
              key={f.key}
              field={f}
              value={values[f.key] ?? ""}
              keepHint={saved.set ? `Leave blank to keep ${saved.hints?.[f.key] ?? "the saved value"}` : undefined}
              onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
            />
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={save.isPending || missingRequired}>
              {save.isPending && <Loader2 className="animate-spin" />} {level === "PLATFORM" ? "Save platform key" : level === "COMPANY" ? "Save for company" : "Save my key"}
            </Button>
            {saved.set && (
              <Button type="button" variant="ghost" onClick={() => (setEditing(false), setValues({}))}>
                Cancel
              </Button>
            )}
            {meta.helpUrl && (
              <a href={meta.helpUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                Where do I get this? <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </form>
      )}
    </Panel>
  );
}

/** Super Admin, WhatsApp webhook card: the callback URL to paste in Meta, and a one-click new verify token. */
function WhatsappWebhookTools({ saved }: { saved: boolean }) {
  const qc = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const { data } = useQuery({
    queryKey: ["integrations"],
    queryFn: () => api.get<{ webhookUrls?: { whatsapp: string } }>("/api/settings/integrations"),
  });
  const generate = useMutation({
    mutationFn: () => api.post<{ token: string }>("/api/credentials/whatsapp_webhook/verify-token", {}),
    onSuccess: (r) => {
      setToken(r.token);
      toast.success("New verify token saved. Paste it in Meta and click Verify and save.");
      qc.invalidateQueries({ queryKey: ["credentials"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success("Copied"));
  const url = data?.webhookUrls?.whatsapp;

  return (
    <div className="mt-4 grid gap-3 rounded-lg border border-slate-200 p-3 text-sm">
      {url && (
        <div className="min-w-0">
          <p className="mb-1 text-xs font-medium text-slate-600">Callback URL</p>
          <div className="flex gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">{url}</code>
            <Button size="icon-sm" variant="outline" onClick={() => copy(url)} aria-label="Copy callback URL">
              <Copy />
            </Button>
          </div>
        </div>
      )}
      {token && (
        <div className="min-w-0">
          <p className="mb-1 text-xs font-medium text-slate-600">New verify token (shown only now)</p>
          <div className="flex gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-emerald-50 px-2 py-1.5 text-xs text-emerald-800">{token}</code>
            <Button size="icon-sm" variant="outline" onClick={() => copy(token)} aria-label="Copy verify token">
              <Copy />
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={generate.isPending}
          onClick={() =>
            (!saved || confirm("Generate a new 32-character verify token? It is saved now and the old token stops working.")) &&
            generate.mutate()
          }
        >
          {generate.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />} Generate token
        </Button>
        <span className="text-xs text-muted-foreground">32 letters and digits, saved at once. Paste it in Meta afterwards.</span>
      </div>
    </div>
  );
}

function SecretField({ field, value, onChange, keepHint }: { field: CredentialField; value: string; onChange: (v: string) => void; keepHint?: string }) {
  const [show, setShow] = useState(false);
  const id = `cred-${field.key}`;
  return (
    <Field label={field.optional ? `${field.label} (optional)` : field.label} htmlFor={id} hint={keepHint ?? field.hint}>
      <div className="relative">
        <Input
          id={id}
          type={field.secret && !show ? "password" : "text"}
          autoComplete="off"
          spellCheck={false}
          placeholder={field.placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn("font-mono text-[13px]", field.secret && "pr-9")}
        />
        {field.secret && (
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted-foreground hover:text-slate-700"
            aria-label={show ? "Hide value" : "Show value"}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        )}
      </div>
    </Field>
  );
}

function StatusPill({ active }: { active: CredentialStatusRow["active"] }) {
  return active ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
      <CheckCircle2 className="size-3.5" /> {SOURCE_LABEL[active]}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      <XCircle className="size-3.5" /> Not set up
    </span>
  );
}

function SendingAccounts({ level, own }: { level: "COMPANY" | "USER"; own: boolean }) {
  const { has } = useMe();
  const email = useEmailAccounts();
  const wa = useWhatsappAccounts();
  const rows = [
    has("email") && { href: "/email", icon: Mail, label: "Email senders (Gmail or your own domain)", items: email.data, tone: "bg-sky-50 text-sky-700" },
    has("whatsapp") && { href: "/whatsapp", icon: MessageCircle, label: "WhatsApp numbers", items: wa.data, tone: "bg-green-50 text-green-700" },
  ].filter(Boolean) as { href: string; icon: typeof Mail; label: string; items?: { shared?: boolean; mine?: boolean }[]; tone: string }[];

  return (
    <Panel title="Sender accounts" bodyClassName="p-0">
      <p className="border-b px-4 py-2.5 text-xs text-muted-foreground">
        {level === "COMPANY"
          ? "Your company's own email addresses and WhatsApp numbers. On the Email and WhatsApp pages, choose which employees can use each one."
          : own
            ? "You send only from senders you add yourself, plus any your Company Admin gave you."
            : "You can send from the company senders your Company Admin gave you, and any you add yourself."}
      </p>
      <ul className="divide-y">
        {rows.map((r) => {
          const shared = r.items?.filter((a) => a.shared && !a.mine).length ?? 0;
          const mine = r.items?.filter((a) => a.mine).length ?? 0;
          return (
            <li key={r.href} className="flex items-center gap-3 px-4 py-3">
              <span className={cn("flex size-9 items-center justify-center rounded-lg", r.tone)}>
                <r.icon className="size-4" />
              </span>
              <div className="flex-1">
                <p className="text-sm font-medium text-slate-800">{r.label}</p>
                <p className="text-xs text-muted-foreground">
                  {r.items === undefined ? "Loading…" : level !== "USER" ? `${r.items.length} connected` : `${mine} yours${own ? "" : ` · ${shared} shared`}`}
                </p>
              </div>
              <Link href={r.href} className="text-sm font-medium text-primary hover:underline">
                Manage →
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="space-y-2 border-t p-4">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">How to add a sender</p>
        {SENDER_GUIDES.filter((g) => (g.id === "whatsapp" ? has("whatsapp") : has("email"))).map((g) => (
          <GuideToggle key={g.id} guide={g.guide} title={g.title} />
        ))}
      </div>
    </Panel>
  );
}

function UrlsToRegister() {
  const { data } = useQuery({
    queryKey: ["integrations"],
    queryFn: () => api.get<{ webhookUrls: { email: string; gmailRedirect: string } }>("/api/settings/integrations"),
  });
  if (!data) return null;
  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success("Copied"));
  return (
    <Panel title="URLs to register with providers">
      <div className="grid gap-3 text-sm md:grid-cols-2">
        {[
          { label: "Google OAuth redirect URI", value: data.webhookUrls.gmailRedirect },
          { label: "Email events webhook", value: data.webhookUrls.email },
        ].map((u) => (
          <div key={u.label} className="min-w-0">
            <p className="mb-1 text-xs font-medium text-slate-600">{u.label}</p>
            <div className="flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">{u.value}</code>
              <Button size="icon-sm" variant="outline" onClick={() => copy(u.value)} aria-label="Copy">
                <Copy />
              </Button>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Users with their own Google OAuth client must add the same redirect URI to their client.</p>
    </Panel>
  );
}

/** Collapsible step-by-step instructions (closed by default). */
function GuideToggle({ guide, title, className }: { guide: SetupGuide; title: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("overflow-hidden rounded-lg border border-sky-100 bg-sky-50/50", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-sky-800 hover:bg-sky-50"
      >
        <BookOpen className="size-3.5" /> {title}
        <ChevronDown className={cn("ml-auto size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2 px-3 pb-3 text-sm text-slate-700">
          <ol className="list-decimal space-y-1.5 pl-5">
            {guide.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {guide.note && <p className="rounded-md bg-white/70 px-2.5 py-1.5 text-xs text-slate-600">{guide.note}</p>}
          {guide.link && (
            <a href={guide.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              {guide.linkLabel ?? "Open"} <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
