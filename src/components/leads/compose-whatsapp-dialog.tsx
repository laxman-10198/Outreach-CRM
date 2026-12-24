"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/common/field";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTemplates, useWhatsappAccounts } from "@/hooks/use-resources";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";

/**
 * One-to-one WhatsApp via the Cloud API. Business-initiated messages must use an
 * approved template; free text is only allowed inside the 24h service window.
 */
export function ComposeWhatsappDialog({ open, onOpenChange, lead }: { open: boolean; onOpenChange: (o: boolean) => void; lead: { _id: string; name: string; phone?: string } | null }) {
  const qc = useQueryClient();
  const accounts = useWhatsappAccounts();
  const { isAdmin } = useMe();
  const templates = useTemplates("WHATSAPP", true);
  const [picked, setAccountId] = useState("");
  const [mode, setMode] = useState<"template" | "text">("template");
  const [templateId, setTemplateId] = useState("");
  const [text, setText] = useState("");
  const [when, setWhen] = useState("");

  // Default: the number assigned to me, else the first active one.
  const active = accounts.data?.filter((a) => a.active) ?? [];
  const accountId = picked || active.find((a) => a.assignedToMe)?._id || active[0]?._id || "";

  const send = useMutation({
    mutationFn: () =>
      api.post<{ scheduled: boolean }>("/api/messages/whatsapp", {
        leadId: lead!._id,
        accountId,
        templateId: mode === "template" ? templateId : undefined,
        text: mode === "text" ? text : undefined,
        scheduledAt: when ? new Date(when).toISOString() : undefined,
      }),
    onSuccess: (r) => {
      toast.success(r.scheduled ? "WhatsApp message scheduled" : "WhatsApp message queued");
      qc.invalidateQueries({ queryKey: ["lead-activity", lead?._id] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const tpl = templates.data?.find((t) => t._id === templateId);
  const noAccounts = accounts.isSuccess && !accounts.data.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>WhatsApp {lead?.name}</DialogTitle>
          <DialogDescription>{lead?.phone ?? "No phone number on file"}</DialogDescription>
        </DialogHeader>
        {noAccounts ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            {isAdmin ? (
              <>
                Add a WhatsApp Cloud API number first in{" "}
                <Link className="font-medium underline" href="/whatsapp">
                  WhatsApp settings
                </Link>
                .
              </>
            ) : (
              "No WhatsApp number is assigned to you yet. Ask your Company Admin to assign one."
            )}
          </p>
        ) : (
          <div className="grid gap-3">
            <Field label="Send from">
              <SimpleSelect value={accountId} onChange={setAccountId} options={(accounts.data ?? []).filter((a) => a.active).map((a) => ({ value: a._id, label: `${a.name}${a.displayPhone ? ` · ${a.displayPhone}` : ""}` }))} />
            </Field>
            <div className="inline-flex rounded-lg bg-muted p-1 text-sm">
              {(["template", "text"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} className={`flex-1 rounded-md px-3 py-1.5 ${mode === m ? "bg-white font-medium shadow-sm" : "text-muted-foreground"}`}>
                  {m === "template" ? "Approved template" : "Free text (24h window)"}
                </button>
              ))}
            </div>
            {mode === "template" ? (
              <>
                <Field label="Template" hint={templates.data?.length ? undefined : "No approved templates yet — sync them from the WhatsApp page."}>
                  <SimpleSelect value={templateId} onChange={setTemplateId} options={(templates.data ?? []).map((t) => ({ value: t._id, label: t.name }))} />
                </Field>
                {tpl?.waBodyText && <p className="rounded-lg bg-green-50 p-3 text-sm whitespace-pre-wrap text-slate-700">{tpl.waBodyText}</p>}
              </>
            ) : (
              <Field label="Message" hint="Only delivered if this customer messaged you in the last 24 hours.">
                <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
              </Field>
            )}
            <Field label="Schedule" hint="Leave empty to send now">
              <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button className="bg-green-600 hover:bg-green-600/90" onClick={() => send.mutate()} disabled={!accountId || (mode === "template" ? !templateId : !text) || send.isPending}>
            {send.isPending ? <Loader2 className="animate-spin" /> : <Send />} {when ? "Schedule" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
