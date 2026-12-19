"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format, isToday } from "date-fns";
import { ArrowLeft, Forward, MailOpen, Paperclip, Reply, ReplyAll, Star, Trash2, Undo2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { MailComposer } from "./mail-composer";
import { MailFrame } from "./mail-frame";
import { addressOf, type ComposeMode, type ComposeSource, type MailDetail, type MailKind, type ThreadEntry } from "./types";

const when = (d: string | null) => (d ? (isToday(new Date(d)) ? format(new Date(d), "h:mm a") : format(new Date(d), "d MMM yyyy, h:mm a")) : "");
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const short = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 160);

function sourceOf(e: ThreadEntry): ComposeSource {
  return {
    kind: e.kind,
    id: e.id,
    fromEmail: addressOf(e.from),
    to: e.to,
    cc: e.cc,
    subject: e.subject,
    account: e.account,
    quotePreview: short(e.text || (e.html ?? "").replace(/<[^>]+>/g, " ")),
  };
}

/** One email and the whole conversation with that lead, Gmail-style, with reply / reply all / forward. */
export function ReadingPane({
  id,
  kind,
  onBack,
  onChanged,
}: {
  id: string;
  kind: MailKind;
  onBack: () => void;
  onChanged: () => void;
}) {
  const url = kind === "in" ? `/api/inbox/${id}` : `/api/inbox/sent/${id}`;
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["inbox-message", kind, id],
    queryFn: async () => {
      const d = await api.get<MailDetail>(url);
      if (kind === "in") onChanged(); // it's read now
      return d;
    },
  });
  const [compose, setCompose] = useState<{ mode: ComposeMode; source: ComposeSource; key: number } | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set([id]));

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(url, body),
    onSuccess: (_r, body) => {
      onChanged();
      if (body.read === false || body.restore) onBack();
      else refetch();
      if (body.restore) toast.success("Moved back to the Inbox");
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (forever: boolean) => api.del<{ mailbox?: boolean }>(`${url}${forever ? "?forever=1" : ""}`),
    onSuccess: (r, forever) => {
      toast.success(
        kind === "out"
          ? "Removed from Sent (it stays on the lead's history)"
          : forever
            ? "Deleted forever"
            : r.mailbox
              ? "Moved to Trash — also in the mailbox's Trash"
              : "Moved to Trash",
      );
      onChanged();
      onBack();
    },
    onError: (e) => toast.error(e.message),
  });

  if (isLoading || !data)
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-64" />
      </div>
    );
  const m = data.message;
  const thread = data.thread.length ? data.thread : [];
  const current = thread.find((t) => t.id === m.id && t.kind === m.kind) ?? {
    id: m.id,
    kind: m.kind,
    at: m.at,
    from: m.from,
    to: m.to,
    cc: m.cc,
    subject: m.subject,
    html: m.html,
    text: m.text,
    campaign: Boolean(m.campaign),
    attachments: m.attachments,
    account: data.account?.email ?? "",
  };
  const entries = thread.some((t) => t.id === current.id) ? thread : [...thread, current];
  const replyAllUseful = (current.kind === "in" ? [...current.to, ...current.cc].filter((e) => addressOf(e) !== current.account.toLowerCase()).length : current.to.length + current.cc.length) > 1;

  const start = (mode: ComposeMode, e: ThreadEntry = current) => setCompose({ mode, source: sourceOf(e), key: Date.now() });
  const toggle = (key: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  return (
    <div>
      <div>
        {/* Toolbar, like Gmail's above an open email */}
        <div className="flex min-h-12 items-center gap-0.5 border-b px-2">
          <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back to list" title="Back">
            <ArrowLeft />
          </Button>
          <span className="mx-1 h-5 w-px bg-border" />
          {m.trashed ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => patch.mutate({ restore: true })}>
                <Undo2 /> Restore
              </Button>
              <Button variant="ghost" size="sm" className="text-rose-600" onClick={() => confirm("Delete this email forever? This can't be undone.") && remove.mutate(true)}>
                <Trash2 /> Delete forever
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="icon-sm"
              title={kind === "out" ? "Remove from Sent" : "Delete"}
              aria-label="Delete"
              disabled={remove.isPending}
              onClick={() => (kind === "out" ? confirm("Remove this email from Sent? It stays on the lead's history.") && remove.mutate(false) : remove.mutate(false))}
            >
              <Trash2 />
            </Button>
          )}
          {kind === "in" && !m.trashed && (
            <>
              <Button variant="ghost" size="icon-sm" title="Mark as unread" aria-label="Mark as unread" onClick={() => patch.mutate({ read: false })}>
                <MailOpen />
              </Button>
              <Button variant="ghost" size="icon-sm" title={m.starred ? "Unstar" : "Star"} aria-label={m.starred ? "Unstar" : "Star"} onClick={() => patch.mutate({ starred: !m.starred })}>
                <Star className={cn(m.starred && "fill-amber-400 text-amber-500")} />
              </Button>
            </>
          )}
          {data.lead && (
            <Link href={`/leads/${data.lead.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ml-auto")}>
              <UserRound /> <span className="max-w-40 truncate">{data.lead.name}</span>
            </Link>
          )}
        </div>
        <header className="px-4 pt-4 pb-2 sm:pl-16">
          <h2 className="text-xl font-normal break-words text-slate-900 sm:text-[22px]">{m.subject || "(no subject)"}</h2>
          {data.lead && <p className="mt-0.5 text-xs text-muted-foreground">Conversation with {data.lead.name}</p>}
        </header>

        <ul className="divide-y">
          {entries.map((e) => {
            const key = `${e.kind}:${e.id}`;
            const isOpen = open.has(e.id) || e === entries[entries.length - 1] || e.id === current.id;
            return (
              <li key={key} className={cn(e.id === current.id && "bg-primary/[0.02]")}>
                <div className="flex items-start gap-3 px-4 py-3">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white",
                      e.kind === "in" ? "bg-sky-600" : "bg-emerald-600",
                    )}
                  >
                    {(e.from.replace(/<.*>/, "").trim() || e.from).charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <button type="button" className="w-full text-left" onClick={() => toggle(e.id)}>
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-0 truncate text-sm font-semibold text-slate-900">{e.from || "(unknown)"}</span>
                        {e.campaign && <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">Campaign</span>}
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{when(e.at)}</span>
                      </div>
                      {isOpen ? (
                        <p className="truncate text-xs text-muted-foreground">
                          to {e.to.join(", ") || "—"}
                          {e.cc.length > 0 && ` · cc ${e.cc.join(", ")}`}
                          {e.kind === "out" && e.id === m.id && m.bcc?.length ? ` · bcc ${m.bcc.join(", ")}` : ""}
                        </p>
                      ) : (
                        <p className="truncate text-sm text-muted-foreground">{short(e.text || (e.html ?? "").replace(/<[^>]+>/g, " "))}</p>
                      )}
                    </button>
                    {isOpen && (
                      <div className="mt-3">
                        {e.html ? <MailFrame html={e.html} /> : <p className="text-sm whitespace-pre-wrap text-slate-800">{e.text}</p>}
                        {e.attachments.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {e.attachments.map((a, i) => (
                              <span
                                key={i}
                                className="flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs"
                                title={e.kind === "in" ? "Open the mailbox to download attachments" : undefined}
                              >
                                <Paperclip className="size-3" /> {a.name} · {kb(a.size)}
                              </span>
                            ))}
                          </div>
                        )}
                        {data.canReply && !m.trashed && (
                          <div className="mt-2 flex gap-1">
                            <Button variant="ghost" size="xs" onClick={() => start("reply", e)}>
                              <Reply /> Reply
                            </Button>
                            <Button variant="ghost" size="xs" onClick={() => start("forward", e)}>
                              <Forward /> Forward
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {!m.trashed &&
          (compose ? (
            <div className="border-t p-3">
              <div className="overflow-hidden rounded-xl border shadow-sm">
                <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs font-medium text-slate-700">
                  {compose.mode === "forward" ? <Forward className="size-3.5" /> : compose.mode === "reply_all" ? <ReplyAll className="size-3.5" /> : <Reply className="size-3.5" />}
                  {compose.mode === "forward" ? "Forward" : compose.mode === "reply_all" ? "Reply all" : "Reply"}
                </div>
                <MailComposer
                  key={compose.key}
                  mode={compose.mode}
                  source={compose.source}
                  editorHeight={220}
                  onSent={() => (setCompose(null), refetch(), onChanged())}
                  onDiscard={() => setCompose(null)}
                />
              </div>
            </div>
          ) : data.canReply ? (
            <div className="flex flex-wrap gap-2 border-t px-4 py-3">
              <Button variant="outline" className="rounded-full" onClick={() => start("reply")}>
                <Reply /> Reply
              </Button>
              {replyAllUseful && (
                <Button variant="outline" className="rounded-full" onClick={() => start("reply_all")}>
                  <ReplyAll /> Reply all
                </Button>
              )}
              <Button variant="outline" className="rounded-full" onClick={() => start("forward")}>
                <Forward /> Forward
              </Button>
            </div>
          ) : (
            <p className="border-t px-4 py-3 text-sm text-muted-foreground">
              {data.lead?.status === "DO_NOT_CONTACT"
                ? "This lead is marked do-not-contact, so replies are turned off."
                : `You can't send from ${data.account?.email ?? "this mailbox"}. Ask your Company Admin for access.`}
            </p>
          ))}
      </div>
    </div>
  );
}
