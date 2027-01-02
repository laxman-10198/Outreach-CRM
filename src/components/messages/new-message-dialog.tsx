"use client";

import { isPhoneOk, PhoneInput } from "@/components/common/phone-input";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/common/field";
import { SimpleSelect } from "@/components/common/simple-select";
import { EmailEditor } from "@/components/templates/email-editor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/hooks/use-me";
import { useEmailAccounts, useTemplates, useWhatsappAccounts } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type Channel = "WHATSAPP" | "EMAIL";

/**
 * Send a WhatsApp message or email to anyone, typed in by hand. The recipient is added to your leads (or matched
 * to the one you already have), so opt-outs, the 24-hour rule and the lead's timeline all apply.
 */
export function NewMessageDialog({ open, onOpenChange, channel: initial }: { open: boolean; onOpenChange: (o: boolean) => void; channel?: Channel }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <NewMessageForm initial={initial} onClose={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function NewMessageForm({ initial, onClose }: { initial?: Channel; onClose: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { has } = useMe();
  const canWa = has("whatsapp");
  const canEmail = has("email");
  const [channel, setChannel] = useState<Channel>(initial ?? (canWa ? "WHATSAPP" : "EMAIL"));
  const [to, setTo] = useState("");
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const [mode, setMode] = useState<"template" | "write">(channel === "WHATSAPP" ? "template" : "write");
  const [templateId, setTemplateId] = useState("");
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("<p>Hi {{name}},</p><p></p><p>Best regards,<br>{{employee_name}}</p>");
  const [editorKey, setEditorKey] = useState(0);
  const [when, setWhen] = useState("");

  const waAccounts = useWhatsappAccounts();
  const emailAccounts = useEmailAccounts();
  const waTemplates = useTemplates("WHATSAPP", true);
  const emailTemplates = useTemplates("EMAIL");

  const accounts =
    channel === "WHATSAPP"
      ? (waAccounts.data ?? []).filter((a) => a.active).map((a) => ({ id: a._id, label: a.displayPhone ? `${a.name} · ${a.displayPhone}` : a.name, mine: !!a.assignedToMe }))
      : (emailAccounts.data ?? []).filter((a) => a.active).map((a) => ({ id: a._id, label: a.email, mine: false }));
  const accountId = account || accounts.find((a) => a.mine)?.id || accounts[0]?.id || "";
  const templates = channel === "WHATSAPP" ? (waTemplates.data ?? []) : (emailTemplates.data ?? []);
  const tpl = templates.find((t) => t._id === templateId);

  const switchChannel = (c: Channel) => {
    setChannel(c);
    setTo(""); // a phone number isn't an email address, and the other way round
    setAccount("");
    setTemplateId("");
    setMode(c === "WHATSAPP" ? "template" : "write");
  };

  // Email: picking a template loads it into the editor, so it can be adjusted before sending.
  const pickEmailTemplate = (id: string) => {
    setTemplateId(id);
    const t = emailTemplates.data?.find((x) => x._id === id);
    if (t) {
      setSubject(t.subject ?? "");
      setHtml(t.html ?? "");
      setEditorKey((k) => k + 1);
    }
  };

  const send = useMutation({
    mutationFn: () =>
      api.post<{ scheduled: boolean; leadId: string; newLead: boolean }>("/api/messages/manual", {
        channel,
        to,
        name: name || undefined,
        accountId,
        templateId: (channel === "WHATSAPP" ? mode === "template" : !!templateId) ? templateId || undefined : undefined,
        text: channel === "WHATSAPP" && mode === "write" ? text : undefined,
        subject: channel === "EMAIL" ? subject : undefined,
        html: channel === "EMAIL" ? html : undefined,
        scheduledAt: when ? new Date(when).toISOString() : undefined,
      }),
    onSuccess: (r) => {
      toast.success(r.scheduled ? "Message scheduled" : "Message queued for sending", {
        description: r.newLead ? "The recipient was added to your leads." : "Added to the recipient's lead timeline.",
        action: { label: "Open lead", onClick: () => router.push(`/leads/${r.leadId}`) },
      });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["nav-counts"] });
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });

  const ready =
    !!to.trim() &&
    (channel !== "WHATSAPP" || isPhoneOk(to)) &&
    !!accountId &&
    (channel === "WHATSAPP" ? (mode === "template" ? !!templateId : !!text.trim()) : !!subject.trim() && !!html.replace(/<[^>]+>/g, "").trim());

  return (
    <DialogContent className={cn(channel === "EMAIL" ? "sm:max-w-4xl" : "sm:max-w-lg")}>
      <DialogHeader>
        <DialogTitle>New message</DialogTitle>
        <DialogDescription>Send to any number or email address. They&apos;re added to your leads so replies, opt-outs and history are tracked.</DialogDescription>
      </DialogHeader>

      <div className="grid max-h-[70vh] gap-3 overflow-y-auto pr-1">
        {canWa && canEmail && (
          <div className="inline-flex w-fit rounded-lg bg-muted p-1 text-sm">
            {(
              [
                ["WHATSAPP", "WhatsApp", MessageCircle],
                ["EMAIL", "Email", Mail],
              ] as const
            ).map(([c, label, Icon]) => (
              <button key={c} type="button" onClick={() => switchChannel(c)} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5", channel === c ? "bg-white font-medium shadow-sm" : "text-muted-foreground")}>
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {channel === "WHATSAPP" ? (
            <Field label="WhatsApp number" required hint="Pick the country, then type the number">
              <PhoneInput value={to} onChange={setTo} />
            </Field>
          ) : (
            <Field label="Email address" required>
              <Input autoFocus type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@company.com" inputMode="email" />
            </Field>
          )}
          <Field label="Name" hint="Optional: used for {{name}}">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Sharma" />
          </Field>
        </div>

        {!accounts.length ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            {channel === "WHATSAPP" ? "No WhatsApp number is assigned to you yet. Ask your Company Admin, or check " : "No email sender is available to you. "}
            <Link className="font-medium underline" href={channel === "WHATSAPP" ? "/whatsapp" : "/email"}>
              {channel === "WHATSAPP" ? "WhatsApp Settings" : "Email settings"}
            </Link>
          </p>
        ) : (
          <Field label="Send from">
            <SimpleSelect value={accountId} onChange={setAccount} options={accounts.map((a) => ({ value: a.id, label: a.mine ? `${a.label} (yours)` : a.label }))} />
          </Field>
        )}

        {channel === "WHATSAPP" ? (
          <>
            <div className="inline-flex w-fit rounded-lg bg-muted p-1 text-sm">
              {(
                [
                  ["template", "Approved template"],
                  ["write", "Write a message"],
                ] as const
              ).map(([m, label]) => (
                <button key={m} type="button" onClick={() => setMode(m)} className={cn("rounded-md px-3 py-1.5", mode === m ? "bg-white font-medium shadow-sm" : "text-muted-foreground")}>
                  {label}
                </button>
              ))}
            </div>
            {mode === "template" ? (
              <Field label="Template" hint="WhatsApp only allows approved templates to start a conversation.">
                <SimpleSelect
                  value={templateId}
                  onChange={setTemplateId}
                  placeholder={templates.length ? "Pick an approved template" : "No approved templates yet: sync them on WhatsApp Settings"}
                  options={templates.map((t) => ({ value: t._id, label: t.name }))}
                />
                {tpl?.waBodyText && <p className="mt-2 rounded-lg bg-green-50 p-3 text-sm whitespace-pre-wrap text-slate-700">{tpl.waBodyText}</p>}
              </Field>
            ) : (
              <Field label="Message" hint="A typed message only goes through if this person messaged you in the last 24 hours (WhatsApp rule). Otherwise use a template.">
                <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} maxLength={4096} placeholder="Hi {{name}}, …" />
              </Field>
            )}
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Template" hint="Optional: loads into the editor so you can adjust it">
                <SimpleSelect value={templateId} onChange={pickEmailTemplate} placeholder="Write your own" options={templates.map((t) => ({ value: t._id, label: t.personal ? `${t.name} (mine)` : t.name }))} />
              </Field>
              <Field label="Subject" required>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="A quick idea for {{company}}" />
              </Field>
            </div>
            <EmailEditor key={editorKey} value={html} onChange={setHtml} height={300} />
          </>
        )}

        <Field label="Schedule" hint="Leave empty to send now">
          <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="w-fit" />
        </Field>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => send.mutate()} disabled={!ready || send.isPending} className={channel === "WHATSAPP" ? "bg-green-600 hover:bg-green-600/90" : undefined}>
          {send.isPending ? <Loader2 className="animate-spin" /> : <Send />} {when ? "Schedule" : "Send"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** "New message" button: opens the dialog. Hidden when the user has neither WhatsApp nor Email. */
export function NewMessageButton({ channel, className }: { channel?: Channel; className?: string }) {
  const { has, isSuperAdmin } = useMe();
  const [open, setOpen] = useState(false);
  if (isSuperAdmin || !(has("whatsapp") || has("email"))) return null;
  return (
    <>
      <Button size="lg" className={className} onClick={() => setOpen(true)}>
        <Send /> New message
      </Button>
      <NewMessageDialog open={open} onOpenChange={setOpen} channel={channel} />
    </>
  );
}
