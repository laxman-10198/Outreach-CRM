"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2, Paperclip, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { SimpleSelect } from "@/components/common/simple-select";
import { EmailEditor } from "@/components/templates/email-editor";
import { Button } from "@/components/ui/button";
import { useEmailAccounts, useTemplates } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { RecipientInput, isEmail } from "./recipient-input";
import { replyDefaults, type ComposeMode, type ComposeSource } from "./types";

const MAX_FILES = 10;
const MAX_BYTES = 8 * 1024 * 1024;
const BLOCKED = /\.(exe|msi|bat|cmd|com|scr|pif|cpl|js|jse|vbs|vbe|wsf|wsh|ps1|psm1|jar|lnk|hta|reg|dll|sys|iso|img|vhd|apk|app|dmg)$/i;
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();

/**
 * Writes an email: new, reply, reply all or forward. To / Cc / Bcc, the rich editor (visual or pasted HTML),
 * templates and attachments. Sent straight away from a company mailbox.
 */
export function MailComposer({
  mode,
  source,
  initialTo,
  editorHeight = 260,
  onSent,
  onDiscard,
  className,
  header,
  collapsed,
}: {
  mode: ComposeMode;
  source?: ComposeSource;
  initialTo?: string[];
  editorHeight?: number;
  onSent: () => void;
  onDiscard: () => void;
  className?: string;
  /** A title bar (compose window); gets the discard action, which asks first when something was written. */
  header?: (discard: () => void) => React.ReactNode;
  /** Only the title bar is shown (minimised window); the draft stays. */
  collapsed?: boolean;
}) {
  const qc = useQueryClient();
  const defaults = source && mode !== "new" ? replyDefaults(mode, source) : { to: initialTo ?? [], cc: [], subject: "" };
  const [to, setTo] = useState<string[]>(defaults.to);
  const [cc, setCc] = useState<string[]>(defaults.cc);
  const [bcc, setBcc] = useState<string[]>([]);
  const [showCc, setShowCc] = useState(defaults.cc.length > 0);
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState(defaults.subject);
  const [html, setHtml] = useState("<p><br></p>");
  const [editorKey, setEditorKey] = useState(0);
  const [account, setAccount] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const accounts = (useEmailAccounts().data ?? []).filter((a) => a.active);
  const templates = useTemplates("EMAIL").data ?? [];
  const replying = mode === "reply" || mode === "reply_all";
  // Replies stay on the conversation's mailbox; new mail and forwards pick one.
  const fixedAccount = replying ? source?.account : null;
  const sourceAccountId = accounts.find((a) => a.email.toLowerCase() === source?.account.toLowerCase())?._id;
  const accountId = account || sourceAccountId || accounts[0]?._id || "";

  const dirty = to.length + cc.length + bcc.length > 0 || plain(html).length > 0 || files.length > 0 || (mode === "new" && subject.trim().length > 0);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (BLOCKED.test(f.name)) {
        toast.error(`"${f.name}" can't be sent: program and script files are blocked`);
        continue;
      }
      if (next.length >= MAX_FILES) {
        toast.error(`Attach at most ${MAX_FILES} files`);
        break;
      }
      if (next.reduce((n, x) => n + x.size, 0) + f.size > MAX_BYTES) {
        toast.error(`Attachments can be up to 8 MB in total — "${f.name}" doesn't fit`);
        continue;
      }
      next.push(f);
    }
    setFiles(next);
  };

  const pickTemplate = (id: string) => {
    const t = templates.find((x) => x._id === id);
    if (!t) return;
    if (!subject.trim() || mode === "new") setSubject(t.subject ?? subject);
    setHtml(t.html ?? "");
    setEditorKey((k) => k + 1);
  };

  const send = useMutation({
    mutationFn: async () => {
      const payload = {
        mode,
        sourceKind: source?.kind,
        sourceId: source?.id,
        accountId: replying ? undefined : accountId,
        to,
        cc: showCc ? cc : [],
        bcc: showBcc ? bcc : [],
        subject,
        html,
      };
      if (!files.length) return api.post<{ newLeads: number }>("/api/inbox/send", payload);
      const form = new FormData();
      form.append("payload", JSON.stringify(payload));
      for (const f of files) form.append("files", f, f.name);
      return api.post<{ newLeads: number }>("/api/inbox/send", form);
    },
    onSuccess: (r) => {
      toast.success(mode === "forward" ? "Forwarded" : replying ? "Reply sent" : "Email sent", {
        description: r.newLeads ? `${r.newLeads === 1 ? "The recipient was" : `${r.newLeads} recipients were`} added to your leads.` : undefined,
      });
      qc.invalidateQueries({ queryKey: ["inbox"] });
      qc.invalidateQueries({ queryKey: ["inbox-message"] });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["nav-counts"] });
      onSent();
    },
    onError: (e) => toast.error(e.message),
  });

  const invalid = [...to, ...(showCc ? cc : []), ...(showBcc ? bcc : [])].filter((e) => !isEmail(e));
  const ready = to.length > 0 && !invalid.length && !!accountId && (plain(html).length > 0 || /<img\b/i.test(html) || files.length > 0 || mode === "forward");

  const discard = () => {
    if (dirty && !confirm("Discard this draft?")) return;
    onDiscard();
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {header?.(discard)}
      <div className={cn("min-h-0 flex-1 overflow-y-auto", collapsed && "hidden")}>
        <div className="flex min-h-10 items-center gap-2 border-b px-3 text-sm">
          <span className="text-muted-foreground">From</span>
          {fixedAccount ? (
            <span className="truncate font-medium text-slate-800">{fixedAccount}</span>
          ) : accounts.length ? (
            <SimpleSelect
              value={accountId}
              onChange={setAccount}
              className="h-8 w-auto min-w-48 border-0 shadow-none"
              options={accounts.map((a) => ({ value: a._id, label: a.displayName ? `${a.displayName} <${a.email}>` : a.email }))}
            />
          ) : (
            <span className="text-rose-600">No mailbox to send from — connect one under Email.</span>
          )}
        </div>
        <RecipientInput
          label="To"
          value={to}
          onChange={setTo}
          autoFocus={mode === "new" || mode === "forward"}
          trailing={
            <div className="flex shrink-0 gap-2 pt-1.5 text-sm text-muted-foreground">
              {!showCc && (
                <button type="button" className="hover:text-foreground hover:underline" onClick={() => setShowCc(true)}>
                  Cc
                </button>
              )}
              {!showBcc && (
                <button type="button" className="hover:text-foreground hover:underline" onClick={() => setShowBcc(true)}>
                  Bcc
                </button>
              )}
            </div>
          }
        />
        {showCc && <RecipientInput label="Cc" value={cc} onChange={setCc} />}
        {showBcc && <RecipientInput label="Bcc" value={bcc} onChange={setBcc} />}
        <div className="flex items-center gap-2 border-b px-3">
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            maxLength={500}
            className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
            aria-label="Subject"
          />
          {templates.length > 0 && (
            <div className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
              <FileText className="size-3.5" />
              <SimpleSelect
                value=""
                onChange={pickTemplate}
                placeholder="Use a template"
                className="h-8 w-40 border-0 text-xs shadow-none"
                options={templates.map((t) => ({ value: t._id, label: t.personal ? `${t.name} (mine)` : t.name }))}
              />
            </div>
          )}
        </div>
        <div className="p-2">
          <EmailEditor key={editorKey} value={html} onChange={setHtml} height={editorHeight} />
        </div>
        {source && mode !== "new" && (
          <p className="mx-3 mb-2 line-clamp-2 rounded-md border-l-2 bg-muted/40 px-2 py-1 text-xs text-muted-foreground" title="Added below your message">
            {mode === "forward" ? "Forwarded message" : "Quoted"}: {source.quotePreview || source.subject}
          </p>
        )}
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3 pb-2">
            {files.map((f, i) => (
              <span key={`${f.name}-${i}`} className="flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1 text-xs">
                <Paperclip className="size-3" />
                <span className="max-w-48 truncate">{f.name}</span>
                <span className="text-muted-foreground">{kb(f.size)}</span>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={cn("flex items-center gap-2 border-t px-3 py-2", collapsed && "hidden")}>
        <Button onClick={() => send.mutate()} disabled={!ready || send.isPending} className="rounded-full px-5">
          {send.isPending ? <Loader2 className="animate-spin" /> : <Send />} Send
        </Button>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
        <Button variant="ghost" size="icon-sm" title="Attach files (up to 8 MB)" aria-label="Attach files" onClick={() => fileInput.current?.click()}>
          <Paperclip />
        </Button>
        {invalid.length > 0 && <span className="truncate text-xs text-rose-600">Check: {invalid.join(", ")}</span>}
        <Button variant="ghost" size="icon-sm" className="ml-auto" title="Discard" aria-label="Discard draft" onClick={discard} disabled={send.isPending}>
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}
