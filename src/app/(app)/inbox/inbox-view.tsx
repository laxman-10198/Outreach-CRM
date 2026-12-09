"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { AlertCircle, ArrowLeft, Inbox, Loader2, Mail, MailOpen, Paperclip, RefreshCw, Reply, Search, Send, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/common/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type Row = {
  id: string;
  leadId: string;
  leadName: string | null;
  account: string | null;
  fromEmail: string;
  fromName: string | null;
  subject: string;
  snippet: string;
  receivedAt: string;
  read: boolean;
  attachments: number;
};
type Mailbox = { id: string; email: string; type: "GMAIL" | "SMTP"; enabled: boolean; lastSyncAt: string | null; error: string | null };
type ListResponse = { items: Row[]; total: number; unread: number; page: number; pageSize: number; mailboxes: Mailbox[] };
type ThreadItem = { id: string; direction: "in" | "out"; at: string; subject: string; text: string; from: string; campaign: boolean };
type Detail = {
  message: { id: string; fromEmail: string; fromName: string | null; to: string; subject: string; text: string; html: string | null; receivedAt: string; attachments: { name: string; size: number }[] };
  lead: { id: string; name: string; email: string | null; status: string } | null;
  account: { id: string; email: string } | null;
  canReply: boolean;
  thread: ThreadItem[];
};

export function InboxView() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ["inbox", filter, q, page],
    queryFn: () => api.get<ListResponse>(`/api/inbox?filter=${filter}&page=${page}&q=${encodeURIComponent(q)}`),
    refetchInterval: 60_000,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["inbox"] });
    qc.invalidateQueries({ queryKey: ["nav-counts"] });
  };
  const sync = useMutation({
    mutationFn: () => api.post<{ queued: number }>("/api/inbox/sync", {}),
    onSuccess: (r) => {
      if (!r.queued) return toast.info("No mailboxes to check. Connect a sender under Email first.");
      toast.success("Checking your mailboxes for new replies…");
      // The worker reads the mailboxes in the background; look again shortly.
      setTimeout(refresh, 8000);
      setTimeout(refresh, 20000);
    },
    onError: (e) => toast.error(e.message),
  });

  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const problems = data?.mailboxes.filter((m) => m.enabled && m.error) ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inbox"
        description="Replies from your leads to the emails and campaigns you sent. Answer them here, from the same mailbox and in the same thread. Other mail in your mailboxes is never brought in."
        actions={
          <Button variant="outline" onClick={() => sync.mutate()} disabled={sync.isPending}>
            <RefreshCw className={cn(sync.isPending && "animate-spin")} /> Check now
          </Button>
        }
      />

      {problems.map((m) => (
        <div key={m.id} className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 size-5 shrink-0" />
          <p>
            <span className="font-semibold">{m.email}:</span> {m.error}{" "}
            <Link href="/email" className="underline">
              Open Email settings
            </Link>
          </p>
        </div>
      ))}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
        {/* List */}
        <section className={cn("rounded-xl border bg-card shadow-xs", selected && "hidden lg:block")}>
          <div className="space-y-3 border-b p-3">
            <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">
              {(["all", "unread"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => (setFilter(f), setPage(1))}
                  className={cn("flex-1 rounded-md px-3 py-1.5 font-medium", filter === f ? "bg-white shadow-xs" : "text-muted-foreground")}
                >
                  {f === "all" ? "All" : `Unread${data?.unread ? ` (${data.unread})` : ""}`}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search name, email or subject" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
            </div>
          </div>

          {list.isLoading ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : !data?.items.length ? (
            <div className="px-6 py-14 text-center text-sm text-muted-foreground">
              <Inbox className="mx-auto mb-3 size-10 text-slate-300" />
              {q || filter === "unread" ? "Nothing matches." : "No replies yet. When a lead answers one of your emails, it shows up here."}
              {!q && filter === "all" && data?.mailboxes.length === 0 && (
                <p className="mt-2">
                  <Link href="/email" className="text-primary underline">
                    Connect a sender
                  </Link>{" "}
                  to start.
                </p>
              )}
            </div>
          ) : (
            <ul className="max-h-[70vh] divide-y overflow-y-auto">
              {data.items.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(r.id)}
                    className={cn("block w-full px-4 py-3 text-left transition-colors hover:bg-muted/50", selected === r.id && "bg-primary/5")}
                  >
                    <div className="flex items-center gap-2">
                      {!r.read && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                      <span className={cn("min-w-0 flex-1 truncate text-sm", r.read ? "text-slate-700" : "font-semibold text-slate-900")}>
                        {r.leadName ?? r.fromName ?? r.fromEmail}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDistanceToNow(new Date(r.receivedAt), { addSuffix: true })}</span>
                    </div>
                    <p className={cn("truncate text-sm", r.read ? "text-slate-600" : "font-medium text-slate-800")}>{r.subject || "(no subject)"}</p>
                    <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                      {r.attachments > 0 && <Paperclip className="size-3 shrink-0" />}
                      {r.snippet}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between border-t px-3 py-2 text-sm">
              <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <span className="text-muted-foreground">
                {page} / {pages}
              </span>
              <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          )}
          {data && data.mailboxes.length > 0 && (
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">
              Checked every few minutes ·{" "}
              {data.mailboxes
                .filter((m) => m.enabled)
                .map((m) => `${m.email}${m.lastSyncAt ? ` (${formatDistanceToNow(new Date(m.lastSyncAt), { addSuffix: true })})` : " (not checked yet)"}`)
                .join(", ") || "reading replies is turned off for all mailboxes"}
            </p>
          )}
        </section>

        {/* Conversation */}
        <section className={cn("min-w-0", !selected && "hidden lg:block")}>
          {selected ? (
            <Conversation key={selected} id={selected} onBack={() => setSelected(null)} onChanged={refresh} />
          ) : (
            <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
              <Mail className="mb-2 size-8 text-slate-300" />
              Pick a reply to read and answer it.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Conversation({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const [body, setBody] = useState("");
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["inbox-message", id],
    queryFn: async () => {
      const d = await api.get<Detail>(`/api/inbox/${id}`);
      onChanged(); // it's read now
      return d;
    },
  });
  const reply = useMutation({
    mutationFn: () => api.post(`/api/inbox/${id}/reply`, { body }),
    onSuccess: () => {
      toast.success("Reply sent");
      setBody("");
      refetch();
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => api.del<{ mailbox: boolean }>(`/api/inbox/${id}`),
    onSuccess: (r) => {
      toast.success(r.mailbox ? "Deleted — also moved to the mailbox's Trash" : "Removed from the Inbox (it's still in the mailbox)");
      onChanged();
      onBack();
    },
    onError: (e) => toast.error(e.message),
  });
  const unread = useMutation({
    mutationFn: () => api.patch(`/api/inbox/${id}`, { read: false }),
    onSuccess: () => (onChanged(), onBack()),
    onError: (e) => toast.error(e.message),
  });

  if (isLoading || !data) return <Skeleton className="h-96" />;
  const m = data.message;
  const earlier = data.thread.filter((t) => t.id !== m.id);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-card shadow-xs">
        <header className="flex flex-wrap items-start gap-3 border-b px-4 py-3">
          <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={onBack} aria-label="Back">
            <ArrowLeft />
          </Button>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-slate-900">{m.subject || "(no subject)"}</h2>
            <p className="text-sm text-slate-700">
              {m.fromName ? `${m.fromName} ` : ""}
              <span className="text-muted-foreground">&lt;{m.fromEmail}&gt;</span>
            </p>
            <p className="text-xs text-muted-foreground">
              To {m.to} · {format(new Date(m.receivedAt), "d MMM yyyy, h:mm a")}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {data.lead && (
              <Link href={`/leads/${data.lead.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <UserRound /> {data.lead.name}
              </Link>
            )}
            <Button variant="ghost" size="icon-sm" title="Mark as unread" aria-label="Mark as unread" onClick={() => unread.mutate()}>
              <MailOpen />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title="Delete"
              aria-label="Delete"
              disabled={remove.isPending}
              onClick={() => confirm("Delete this reply? It's removed from the Inbox and moved to the mailbox's Trash.") && remove.mutate()}
            >
              <Trash2 className="text-rose-600" />
            </Button>
          </div>
        </header>
        <div className="px-4 py-4">
          {m.html ? <MailFrame html={m.html} /> : <p className="text-sm whitespace-pre-wrap text-slate-800">{m.text}</p>}
          {m.attachments.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {m.attachments.map((a, i) => (
                <span key={i} className="flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs" title="Open the mailbox to download attachments">
                  <Paperclip className="size-3" /> {a.name} · {Math.max(1, Math.round(a.size / 1024))} KB
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Reply */}
      <div className="rounded-xl border bg-card p-4 shadow-xs">
        {data.canReply ? (
          <>
            <p className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-800">
              <Reply className="size-4" /> Reply to {m.fromName ?? m.fromEmail}
              <span className="font-normal text-muted-foreground">from {data.account?.email}</span>
            </p>
            <Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your reply…" />
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Sent in the same email thread, with their message quoted below yours.</p>
              <Button onClick={() => reply.mutate()} disabled={!body.trim() || reply.isPending}>
                {reply.isPending ? <Loader2 className="animate-spin" /> : <Send />} Send reply
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {data.lead?.status === "DO_NOT_CONTACT"
              ? "This lead is marked do-not-contact, so replies are turned off."
              : `You can't send from ${data.account?.email ?? "this mailbox"}. Ask your Company Admin for access, or email the lead from the lead's page.`}
          </p>
        )}
      </div>

      {/* Earlier messages with this lead */}
      {earlier.length > 0 && (
        <div className="rounded-xl border bg-card shadow-xs">
          <h3 className="border-b px-4 py-2.5 text-sm font-semibold text-slate-800">Conversation with this lead</h3>
          <ul className="divide-y">
            {[...earlier].reverse().map((t) => (
              <ThreadRow key={t.id} t={t} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ThreadRow({ t }: { t: ThreadItem }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="px-4 py-3">
      <button type="button" className="w-full text-left" onClick={() => setOpen((o) => !o)}>
        <div className="flex items-center gap-2 text-sm">
          <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", t.direction === "in" ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700")}>
            {t.direction === "in" ? "Received" : t.campaign ? "Campaign" : "Sent"}
          </span>
          <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{t.subject || "(no subject)"}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{t.at ? format(new Date(t.at), "d MMM, h:mm a") : ""}</span>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.from}</p>
      </button>
      {t.text && <p className={cn("mt-2 text-sm whitespace-pre-wrap text-slate-700", !open && "line-clamp-2")}>{t.text}</p>}
    </li>
  );
}

/** The lead's HTML email, isolated: no scripts, no access to the app; links open in a new tab. */
function MailFrame({ html }: { html: string }) {
  const [height, setHeight] = useState(200);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:"><base target="_blank"><style>body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1f2937;word-wrap:break-word}img{max-width:100%;height:auto}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #e5e7eb;color:#6b7280}</style></head><body>${html}</body></html>`;
  return (
    <iframe
      title="Email"
      srcDoc={doc}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      className="w-full border-0"
      style={{ height }}
      onLoad={(e) => {
        const body = e.currentTarget.contentDocument?.body;
        if (body) setHeight(Math.min(Math.max(body.scrollHeight + 16, 120), 2000));
      }}
    />
  );
}
