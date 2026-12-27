"use client";

import { cloneElement, useEffect, useEffectEvent, useRef, useState, type ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { FileText, Loader2, Paperclip, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { SimpleSelect } from "@/components/common/simple-select";
import { EmailEditor } from "@/components/templates/email-editor";
import { Button } from "@/components/ui/button";
import { useEmailAccounts, useTemplates } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { RecipientInput, isEmail } from "./recipient-input";
import { replyDefaults, type ComposeMode, type ComposeSource, type DraftData } from "./types";

const MAX_FILES = 10;
const MAX_BYTES = 8 * 1024 * 1024;
const BLOCKED = /\.(exe|msi|bat|cmd|com|scr|pif|cpl|js|jse|vbs|vbe|wsf|wsh|ps1|psm1|jar|lnk|hta|reg|dll|sys|iso|img|vhd|apk|app|dmg)$/i;
/** Saved this long after the last keystroke. */
const DRAFT_DELAY = 1500;
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();

type DraftBody = Record<string, unknown>;

/**
 * Keeps one compose window's draft on the server: saves run one after another (so a slow first save can't
 * create a second draft) and stop once the mail is sent or discarded.
 */
class DraftStore {
  id: string | null;
  private chain: Promise<unknown> = Promise.resolve();
  private stopped = false;

  constructor(id: string | null) {
    this.id = id;
  }

  save(body: DraftBody, onSaved: () => void) {
    this.chain = this.chain.then(async () => {
      if (this.stopped) return;
      try {
        const r = this.id ? await api.put<{ id: string }>(`/api/inbox/drafts/${this.id}`, body) : await api.post<{ id: string }>("/api/inbox/drafts", body);
        this.id = r.id;
        onSaved();
      } catch {
        // Saving a draft is best effort; sending still works.
      }
    });
    return this.chain;
  }

  /** No more saves (sending, or closed); waits for one already running. */
  async stop() {
    this.stopped = true;
    await this.chain;
  }

  resume() {
    this.stopped = false;
  }

  get active() {
    return !this.stopped;
  }

  async remove() {
    await this.stop();
    if (this.id) await api.del(`/api/inbox/drafts/${this.id}`).catch(() => {});
  }
}

export type ComposerActions = {
  /** Asks first when something was written, then deletes the draft. */
  discard: () => void;
  /** Saves the draft (if anything was written) and closes, like Gmail's ✕. */
  close: () => void;
};

/**
 * Writes an email: new, reply, reply all or forward. To / Cc / Bcc, a simple editor (switchable to the full visual
 * editor or pasted HTML), templates and attachments. Saved to Drafts as it is written; sent from a company mailbox.
 */
export function MailComposer({
  mode,
  source,
  initialTo,
  draft,
  fromAccount,
  editorHeight = 260,
  onSent,
  onDiscard,
  onClose,
  className,
  header,
  collapsed,
  fill = false,
}: {
  mode: ComposeMode;
  source?: ComposeSource;
  initialTo?: string[];
  /** A saved draft to carry on with. */
  draft?: DraftData;
  /** Default mailbox for a new mail. */
  fromAccount?: string;
  editorHeight?: number;
  onSent: () => void;
  onDiscard: () => void;
  /** Closing without discarding (the draft stays in Drafts). Defaults to onDiscard's close. */
  onClose?: () => void;
  className?: string;
  /** A title bar (compose window); it is given the composer's `close` and `discard`. */
  header?: ReactElement<Partial<ComposerActions>>;
  /** Only the title bar is shown (minimised window); the draft stays. */
  collapsed?: boolean;
  /** The writing area fills the rest of a fixed-height window. */
  fill?: boolean;
}) {
  const qc = useQueryClient();
  const defaults = draft
    ? { to: draft.to, cc: draft.cc, subject: draft.subject }
    : source && mode !== "new"
      ? replyDefaults(mode, source)
      : { to: initialTo ?? [], cc: [], subject: "" };
  const [to, setTo] = useState<string[]>(defaults.to);
  const [cc, setCc] = useState<string[]>(defaults.cc);
  const [bcc, setBcc] = useState<string[]>(draft?.bcc ?? []);
  const [showCc, setShowCc] = useState(defaults.cc.length > 0);
  const [showBcc, setShowBcc] = useState((draft?.bcc.length ?? 0) > 0);
  const [subject, setSubject] = useState(defaults.subject);
  const [html, setHtml] = useState(draft?.html || "<p><br></p>");
  const [editor, setEditor] = useState<{ key: number; start?: "visual" }>({ key: 0 });
  const [account, setAccount] = useState(draft?.accountId ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [store] = useState(() => new DraftStore(draft?.id ?? null));

  const accounts = (useEmailAccounts().data ?? []).filter((a) => a.active);
  const templates = useTemplates("EMAIL").data ?? [];
  const replying = mode === "reply" || mode === "reply_all";
  // Replies stay on the conversation's mailbox; new mail and forwards pick one.
  const fixedAccount = replying ? source?.account : null;
  const sourceAccountId = accounts.find((a) => a.email.toLowerCase() === source?.account.toLowerCase())?._id;
  const accountId = account || sourceAccountId || (accounts.some((a) => a._id === fromAccount) ? fromAccount! : "") || accounts[0]?._id || "";

  const dirty = to.length + cc.length + bcc.length > 0 || plain(html).length > 0 || files.length > 0 || (mode === "new" && subject.trim().length > 0);

  const draftBody = () => ({
    mode,
    sourceKind: source?.kind,
    sourceId: source?.id,
    accountId: accountId || undefined,
    to,
    cc: showCc ? cc : [],
    bcc: showBcc ? bcc : [],
    subject,
    html,
  });

  const saveDraft = () =>
    store.save(draftBody(), () => {
      setSavedAt(new Date());
      qc.invalidateQueries({ queryKey: ["inbox", "drafts"] });
    });

  // Save shortly after each change.
  const snapshot = JSON.stringify(draftBody());
  const autosave = useEffectEvent(() => {
    if (dirty && store.active) void saveDraft();
  });
  useEffect(() => {
    const t = setTimeout(autosave, DRAFT_DELAY);
    return () => clearTimeout(t);
  }, [snapshot]);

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
    // A designed template is shown in the full visual editor.
    setEditor((e) => ({ key: e.key + 1, start: "visual" }));
  };

  const send = useMutation({
    mutationFn: async () => {
      await store.stop();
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
        draftId: store.id ?? undefined,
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
    onError: (e) => {
      store.resume();
      toast.error(e.message);
    },
  });

  const invalid = [...to, ...(showCc ? cc : []), ...(showBcc ? bcc : [])].filter((e) => !isEmail(e));
  const ready = to.length > 0 && !invalid.length && !!accountId && (plain(html).length > 0 || /<img\b/i.test(html) || files.length > 0 || mode === "forward");

  const discard = () => {
    if (dirty && !confirm("Discard this draft?")) return;
    void store.remove().then(() => qc.invalidateQueries({ queryKey: ["inbox"] }));
    onDiscard();
  };

  const close = () => {
    if (dirty || store.id) {
      void saveDraft()
        .then(() => store.stop())
        .then(() => {
          if (store.id) toast.success("Saved to Drafts");
          qc.invalidateQueries({ queryKey: ["inbox"] });
        });
    }
    (onClose ?? onDiscard)();
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {header && cloneElement(header, { discard, close })}
      <div className={cn("min-h-0 flex-1 overflow-y-auto", fill && "flex flex-col", collapsed && "hidden")}>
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
          autoFocus={(mode === "new" || mode === "forward") && !draft}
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
        <EmailEditor key={editor.key} value={html} onChange={setHtml} height={editorHeight} simple start={editor.start} fill={fill} className={cn("border-b", fill && "flex-1 shrink-0")} />
        {source && mode !== "new" && (
          <p className="mx-3 mt-2 mb-2 line-clamp-2 rounded-md border-l-2 bg-muted/40 px-2 py-1 text-xs text-muted-foreground" title="Added below your message">
            {mode === "forward" ? "Forwarded message" : "Quoted"}: {source.quotePreview || source.subject}
          </p>
        )}
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3 py-2">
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
        <Button variant="ghost" size="icon-sm" title="Attach files: photos, PDF, Word, Excel… (up to 8 MB)" aria-label="Attach files" onClick={() => fileInput.current?.click()}>
          <Paperclip />
        </Button>
        {invalid.length > 0 ? (
          <span className="truncate text-xs text-rose-600">Check: {invalid.join(", ")}</span>
        ) : (
          savedAt && (
            <span className="truncate text-xs text-muted-foreground" title={files.length ? "Attachments aren't kept in drafts" : undefined}>
              Draft saved {format(savedAt, "h:mm a")}
            </span>
          )
        )}
        <Button variant="ghost" size="icon-sm" className="ml-auto" title="Discard draft" aria-label="Discard draft" onClick={discard} disabled={send.isPending}>
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}
