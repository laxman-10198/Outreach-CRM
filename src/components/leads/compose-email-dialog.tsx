"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Field } from "@/components/common/field";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { EmailEditor } from "@/components/templates/email-editor";
import { useEmailAccounts, useTemplates } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";

/** One-to-one email: template or custom HTML, send now or schedule. */
export function ComposeEmailDialog({ open, onOpenChange, lead }: { open: boolean; onOpenChange: (o: boolean) => void; lead: { _id: string; name: string; email?: string; category?: string | null } | null }) {
  const qc = useQueryClient();
  const accounts = useEmailAccounts();
  const templates = useTemplates("EMAIL");
  const [picked, setPicked] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [when, setWhen] = useState("");
  const [editorKey, setEditorKey] = useState(0);
  // Picking a template loads it into the editor, so it can be adjusted before sending.
  const pickTemplate = (id: string) => {
    setTemplateId(id);
    const t = templates.data?.find((x) => x._id === id);
    setSubject(t?.subject ?? "");
    setHtml(t?.html ?? "");
    setEditorKey((k) => k + 1);
  };

  // Templates for the lead's business type first, then general ones, then the rest.
  const leadCat = (lead?.category ?? "").toLowerCase().replace(/_/g, " ");
  const rank = (c?: string | null) => {
    const v = (c ?? "").toLowerCase();
    if (v && leadCat && (leadCat.includes(v) || v.includes(leadCat))) return 0;
    return v === "any business" ? 1 : 2;
  };
  const templateOptions = [...(templates.data ?? [])]
    .sort((a, b) => rank(a.category) - rank(b.category))
    .map((t) => ({ value: t._id, label: rank(t.category) === 0 ? `★ ${t.name} (suggested)` : t.name }));

  const accountId = picked || accounts.data?.find((a) => a.active)?._id || "";
  const setAccountId = setPicked;
  const close = () => {
    setTemplateId("");
    setSubject("");
    setHtml("");
    setWhen("");
    onOpenChange(false);
  };

  const send = useMutation({
    mutationFn: () =>
      api.post<{ scheduled: boolean }>("/api/messages/email", {
        leadId: lead!._id,
        accountId,
        templateId: templateId || undefined,
        subject: subject || undefined,
        html: html.replace(/<[^>]+>/g, "").trim() ? html : undefined,
        scheduledAt: when ? new Date(when).toISOString() : undefined,
      }),
    onSuccess: (r) => {
      toast.success(r.scheduled ? "Email scheduled" : "Email queued for sending");
      qc.invalidateQueries({ queryKey: ["lead-activity", lead?._id] });
      close();
    },
    onError: (e) => toast.error(e.message),
  });

  const tpl = templates.data?.find((t) => t._id === templateId);
  const noAccounts = accounts.isSuccess && !accounts.data.length;

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Email {lead?.name}</DialogTitle>
          <DialogDescription>{lead?.email ?? "No email address on file"}</DialogDescription>
        </DialogHeader>
        {noAccounts ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            Connect a Gmail or custom-domain sender first in{" "}
            <Link className="font-medium underline" href="/email">
              Email settings
            </Link>
            .
          </p>
        ) : (
          <div className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Send from">
                <SimpleSelect value={accountId} onChange={setAccountId} options={(accounts.data ?? []).filter((a) => a.active).map((a) => ({ value: a._id, label: a.email }))} />
              </Field>
              <Field label="Template" hint="Optional: loads into the editor so you can adjust it">
                <SimpleSelect value={templateId} onChange={pickTemplate} placeholder="No template" options={[{ value: "", label: "No template" }, ...templateOptions]} />
              </Field>
            </div>
            <Field label="Subject" hint={tpl ? `Leave empty to use: “${tpl.subject}”` : undefined}>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={tpl?.subject ?? "Subject"} />
            </Field>
            <Field label="Message" hint="Variables like {{name}} are filled in. An unsubscribe link is added automatically.">
              <EmailEditor key={editorKey} value={html} onChange={setHtml} height={300} />
            </Field>
            <Field label="Schedule" hint="Leave empty to send now">
              <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => send.mutate()} disabled={!lead?.email || !accountId || (!templateId && (!subject || !html.replace(/<[^>]+>/g, "").trim())) || send.isPending}>
            {send.isPending ? <Loader2 className="animate-spin" /> : <Send />} {when ? "Schedule" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
