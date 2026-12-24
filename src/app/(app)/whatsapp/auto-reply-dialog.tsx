"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/common/field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api-client";
import { waAutoReplySchema } from "@/lib/schemas";
import type { WhatsappAccountRow } from "@/lib/types";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Greeting and menu answers for one number. Mount it with a `key` per number: it reads the saved values once. */
export function AutoReplyDialog({ account, onClose }: { account: WhatsappAccountRow; onClose: () => void }) {
  const qc = useQueryClient();
  const saved = account.autoReply;
  const [enabled, setEnabled] = useState(saved?.enabled ?? false);
  const [greeting, setGreeting] = useState(saved?.greeting ?? "");
  const [options, setOptions] = useState((saved?.options ?? []).map(({ key, reply }) => ({ key, reply })));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (autoReply: unknown) => api.patch(`/api/whatsapp-accounts/${account._id}`, { autoReply }),
    onSuccess: () => {
      toast.success(enabled ? "Auto-reply is on" : "Auto-reply saved (off)");
      qc.invalidateQueries({ queryKey: ["whatsapp-accounts"] });
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const submit = () => {
    const r = waAutoReplySchema.safeParse({ enabled, greeting, options });
    if (r.success) return save.mutate(r.data);
    setErrors(Object.fromEntries(r.error.issues.map((i) => [i.path.slice(0, 2).join("."), i.message])));
  };
  const nextKey = KEYS.find((k) => !options.some((o) => o.key === k));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Auto-reply · {account.name}</DialogTitle>
          <DialogDescription>Sent from this number when a customer messages you. Chats stay unread in the WhatsApp Inbox so your team can follow up.</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm font-medium">
            Send automatic replies
            <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Send automatic replies" />
          </label>
          <Field label="Greeting message" htmlFor="wa-greeting" hint="Sent once, the first time a customer ever messages this number." error={errors.greeting}>
            <Textarea id="wa-greeting" className="max-h-64 min-h-32" maxLength={4096} value={greeting} onChange={(e) => setGreeting(e.target.value)} />
          </Field>
          <div className="space-y-3">
            <p className="text-[13px] font-medium text-slate-700">
              Menu answers
              <span className="block text-xs font-normal text-muted-foreground">Sent when the customer replies with just that number. Stops once someone from your team replies in the chat.</span>
            </p>
            {options.map((o, i) => (
              <div key={o.key} className="flex items-start gap-2">
                <Field label={`When they reply ${o.key}`} htmlFor={`wa-option-${o.key}`} error={errors[`options.${i}`]} className="flex-1">
                  <Textarea
                    id={`wa-option-${o.key}`}
                    className="max-h-48"
                    maxLength={4096}
                    value={o.reply}
                    onChange={(e) => setOptions(options.map((x) => (x.key === o.key ? { ...x, reply: e.target.value } : x)))}
                  />
                </Field>
                <Button variant="ghost" size="icon-sm" className="mt-6" aria-label={`Remove answer ${o.key}`} onClick={() => (setErrors({}), setOptions(options.filter((x) => x.key !== o.key)))}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            {nextKey && (
              <Button variant="outline" size="sm" onClick={() => setOptions([...options, { key: nextKey, reply: "" }].sort((a, b) => a.key.localeCompare(b.key)))}>
                <Plus /> Add answer for {nextKey}
              </Button>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={save.isPending} onClick={submit} className="bg-green-600 hover:bg-green-600/90">
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
