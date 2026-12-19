"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, isThisYear, isToday } from "date-fns";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Mail,
  MailCheck,
  MailOpen,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Star,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { ComposeWindow } from "@/components/mail/compose-window";
import { MailboxProfile } from "@/components/mail/mailbox-profile";
import { ReadingPane } from "@/components/mail/reading-pane";
import type { ComposeRequest, Folder, MailKind, MailList, MailRow } from "@/components/mail/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const FOLDERS: { id: Folder; label: string; icon: typeof Inbox }[] = [
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "starred", label: "Starred", icon: Star },
  { id: "sent", label: "Sent", icon: Send },
  { id: "trash", label: "Trash", icon: Trash2 },
];

const EMPTY: Record<Folder, string> = {
  inbox: "No replies yet. When a lead answers one of your emails, it shows up here.",
  starred: "No starred emails. Star the ones you want to find quickly.",
  sent: "Nothing sent yet. Click Compose to write your first email.",
  trash: "Trash is empty.",
};

const listTime = (d: string) => {
  const t = new Date(d);
  return isToday(t) ? format(t, "h:mm a") : isThisYear(t) ? format(t, "d MMM") : format(t, "d MMM yy");
};

type Bulk = "read" | "unread" | "star" | "unstar" | "trash" | "restore" | "delete_forever";

export function InboxView() {
  const qc = useQueryClient();
  const { me } = useMe();
  const [folder, setFolder] = useState<Folder>("inbox");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [q, setQ] = useState("");
  const [account, setAccount] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<{ id: string; kind: MailKind } | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [compose, setCompose] = useState<(ComposeRequest & { key: number }) | null>(null);
  const canCompose = me?.role !== "SUPER_ADMIN";

  const params = new URLSearchParams({ folder, page: String(page), q });
  if (unreadOnly && folder !== "sent") params.set("unread", "1");
  if (account) params.set("account", account);
  const list = useQuery({
    queryKey: ["inbox", folder, unreadOnly, q, account, page],
    queryFn: () => api.get<MailList>(`/api/inbox?${params}`),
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
      setTimeout(refresh, 8000);
      setTimeout(refresh, 20000);
    },
    onError: (e) => toast.error(e.message),
  });
  const bulk = useMutation({
    mutationFn: (action: Bulk) => api.post<{ count: number }>("/api/inbox/bulk", { kind: folder === "sent" ? "out" : "in", ids: [...checked], action }),
    onSuccess: (r, action) => {
      const n = r.count;
      const msg: Record<Bulk, string> = {
        read: `${n} marked as read`,
        unread: `${n} marked as unread`,
        star: `${n} starred`,
        unstar: `${n} unstarred`,
        trash: folder === "sent" ? `${n} removed from Sent` : `${n} moved to Trash`,
        restore: `${n} moved back to the Inbox`,
        delete_forever: `${n} deleted forever`,
      };
      toast.success(msg[action]);
      if (selected && checked.has(selected.id) && ["trash", "restore", "delete_forever"].includes(action)) setSelected(null);
      setChecked(new Set());
      refresh();
      qc.invalidateQueries({ queryKey: ["inbox-message"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const star = useMutation({
    mutationFn: (r: MailRow) => api.patch(`/api/inbox/${r.id}`, { starred: !r.starred }),
    onSuccess: () => (refresh(), qc.invalidateQueries({ queryKey: ["inbox-message"] })),
    onError: (e) => toast.error(e.message),
  });

  const data = list.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 30;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const problems = data?.mailboxes.filter((m) => m.enabled && m.error) ?? [];
  const allChecked = items.length > 0 && items.every((r) => checked.has(r.id));
  const counts = data?.counts;

  const go = (f: Folder) => {
    setFolder(f);
    setPage(1);
    setChecked(new Set());
    setSelected(null);
    setUnreadOnly(false);
  };
  const openCompose = (req: ComposeRequest) => {
    if (compose && !confirm("Discard the email you're writing?")) return;
    setCompose({ ...req, key: Date.now() });
  };

  const folderNav = (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {FOLDERS.map((f) => {
        const count = f.id === "inbox" ? counts?.unread : f.id === "starred" ? counts?.starred : f.id === "trash" ? counts?.trash : undefined;
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => go(f.id)}
            className={cn(
              "flex shrink-0 items-center gap-3 rounded-full px-4 py-2 text-sm transition-colors lg:rounded-l-none lg:rounded-r-full lg:pl-5",
              folder === f.id ? "bg-primary/10 font-semibold text-primary" : "text-slate-700 hover:bg-muted",
            )}
          >
            <f.icon className={cn("size-4", f.id === "starred" && folder === f.id && "fill-current")} />
            <span className="flex-1 text-left">{f.label}</span>
            {!!count && <span className={cn("text-xs", f.id === "inbox" ? "font-semibold" : "text-muted-foreground")}>{count}</span>}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inbox"
        description="Write, reply, reply all and forward from your company mailboxes. Replies from your leads arrive here; other mail in your mailboxes is never brought in."
        actions={
          <>
            <Button variant="outline" onClick={() => sync.mutate()} disabled={sync.isPending}>
              <RefreshCw className={cn(sync.isPending && "animate-spin")} /> Check now
            </Button>
            {data && <MailboxProfile mailboxes={data.mailboxes} current={account} />}
          </>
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

      <div className="grid items-start gap-4 lg:grid-cols-[200px_minmax(320px,420px)_1fr]">
        {/* Folders */}
        <aside className="space-y-3 lg:sticky lg:top-4">
          {canCompose && (
            <Button size="lg" className="h-12 rounded-2xl px-6 shadow-sm" onClick={() => openCompose({ mode: "new" })}>
              <Pencil /> Compose
            </Button>
          )}
          {folderNav}
          {data && data.mailboxes.length > 1 && (
            <SimpleSelect
              value={account}
              onChange={(v) => (setAccount(v === "all" ? "" : v), setPage(1))}
              placeholder="All mailboxes"
              className="w-full text-xs"
              options={[{ value: "all", label: "All mailboxes" }, ...data.mailboxes.map((m) => ({ value: m.id, label: m.email }))]}
            />
          )}
        </aside>

        {/* List */}
        <section className={cn("min-w-0 rounded-xl border bg-card shadow-xs", selected && "hidden lg:block")}>
          <div className="space-y-2 border-b p-3">
            <div className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="rounded-full pl-9" placeholder="Search mail" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
            </div>
            <div className="flex min-h-8 items-center gap-1">
              <Checkbox
                checked={allChecked}
                onCheckedChange={(v) => setChecked(v ? new Set(items.map((r) => r.id)) : new Set())}
                aria-label="Select all on this page"
                className="mr-2 ml-1"
                disabled={!items.length}
              />
              {checked.size > 0 ? (
                <>
                  <span className="mr-1 text-xs text-muted-foreground">{checked.size} selected</span>
                  {folder === "trash" ? (
                    <>
                      <Button variant="ghost" size="icon-sm" title="Restore" aria-label="Restore" onClick={() => bulk.mutate("restore")}>
                        <Undo2 />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        title="Delete forever"
                        aria-label="Delete forever"
                        onClick={() => confirm(`Delete ${checked.size} email(s) forever? This can't be undone.`) && bulk.mutate("delete_forever")}
                      >
                        <Trash2 className="text-rose-600" />
                      </Button>
                    </>
                  ) : folder === "sent" ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      title="Remove from Sent"
                      aria-label="Remove from Sent"
                      onClick={() => confirm(`Remove ${checked.size} email(s) from Sent? They stay on the leads' history.`) && bulk.mutate("trash")}
                    >
                      <Trash2 className="text-rose-600" />
                    </Button>
                  ) : (
                    <>
                      <Button variant="ghost" size="icon-sm" title="Mark as read" aria-label="Mark as read" onClick={() => bulk.mutate("read")}>
                        <MailCheck />
                      </Button>
                      <Button variant="ghost" size="icon-sm" title="Mark as unread" aria-label="Mark as unread" onClick={() => bulk.mutate("unread")}>
                        <MailOpen />
                      </Button>
                      <Button variant="ghost" size="icon-sm" title="Star" aria-label="Star" onClick={() => bulk.mutate("star")}>
                        <Star />
                      </Button>
                      <Button variant="ghost" size="icon-sm" title="Delete" aria-label="Delete" onClick={() => bulk.mutate("trash")}>
                        <Trash2 className="text-rose-600" />
                      </Button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <Button variant="ghost" size="icon-sm" title="Refresh" aria-label="Refresh" onClick={refresh}>
                    <RefreshCw className={cn(list.isFetching && "animate-spin")} />
                  </Button>
                  {(folder === "inbox" || folder === "starred") && (
                    <button
                      type="button"
                      onClick={() => (setUnreadOnly((u) => !u), setPage(1))}
                      className={cn("rounded-full border px-2.5 py-0.5 text-xs", unreadOnly ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}
                    >
                      Unread
                    </button>
                  )}
                </>
              )}
              <span className="ml-auto flex items-center gap-0.5 text-xs text-muted-foreground">
                {total > 0 && `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}
                <Button variant="ghost" size="icon-xs" aria-label="Newer" disabled={page <= 1} onClick={() => (setPage((p) => p - 1), setChecked(new Set()))}>
                  <ChevronLeft />
                </Button>
                <Button variant="ghost" size="icon-xs" aria-label="Older" disabled={page >= pages} onClick={() => (setPage((p) => p + 1), setChecked(new Set()))}>
                  <ChevronRight />
                </Button>
              </span>
            </div>
          </div>

          {list.isLoading ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : !items.length ? (
            <div className="px-6 py-14 text-center text-sm text-muted-foreground">
              <Mail className="mx-auto mb-3 size-10 text-slate-300" />
              {q || unreadOnly ? "Nothing matches." : EMPTY[folder]}
              {!q && folder === "inbox" && data?.mailboxes.length === 0 && (
                <p className="mt-2">
                  <Link href="/email" className="text-primary underline">
                    Connect a mailbox
                  </Link>{" "}
                  to start.
                </p>
              )}
            </div>
          ) : (
            <ul className="max-h-[72vh] divide-y overflow-y-auto">
              {items.map((r) => {
                const isSel = selected?.id === r.id;
                return (
                  <li
                    key={r.id}
                    className={cn(
                      "group flex items-start gap-2 px-3 py-2.5 transition-colors hover:bg-muted/50",
                      isSel ? "bg-primary/5" : !r.read && "bg-sky-50/40",
                      checked.has(r.id) && "bg-amber-50/60",
                    )}
                  >
                    <div className="flex flex-col items-center gap-1.5 pt-0.5">
                      <Checkbox
                        checked={checked.has(r.id)}
                        onCheckedChange={(v) =>
                          setChecked((s) => {
                            const n = new Set(s);
                            if (v) n.add(r.id);
                            else n.delete(r.id);
                            return n;
                          })
                        }
                        aria-label="Select"
                      />
                      {r.kind === "in" && folder !== "trash" && (
                        <button type="button" aria-label={r.starred ? "Unstar" : "Star"} onClick={() => star.mutate(r)} className="text-slate-400 hover:text-amber-500">
                          <Star className={cn("size-4", r.starred && "fill-amber-400 text-amber-500")} />
                        </button>
                      )}
                    </div>
                    <button type="button" onClick={() => setSelected({ id: r.id, kind: r.kind })} className="min-w-0 flex-1 text-left">
                      <div className="flex items-center gap-2">
                        <span className={cn("min-w-0 flex-1 truncate text-sm", r.read ? "text-slate-700" : "font-semibold text-slate-900")}>
                          {folder === "sent" ? `To: ${r.name}` : r.name}
                        </span>
                        {r.attachments > 0 && <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />}
                        <span className={cn("shrink-0 text-xs", r.read ? "text-muted-foreground" : "font-semibold text-slate-900")}>{listTime(r.at)}</span>
                      </div>
                      <p className={cn("truncate text-sm", r.read ? "text-slate-600" : "font-medium text-slate-900")}>
                        {r.campaign && <span className="mr-1 rounded bg-violet-50 px-1 text-[10px] font-medium text-violet-700">Campaign</span>}
                        {r.subject || "(no subject)"}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{r.snippet}</p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {data && data.mailboxes.length > 0 && (
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">
              Replies checked every few minutes ·{" "}
              {data.mailboxes
                .filter((m) => m.enabled)
                .map((m) => `${m.email}${m.lastSyncAt ? ` (${formatDistanceToNow(new Date(m.lastSyncAt), { addSuffix: true })})` : " (not checked yet)"}`)
                .join(", ") || "reading replies is turned off for all mailboxes"}
            </p>
          )}
        </section>

        {/* Reading pane */}
        <section className={cn("min-w-0", !selected && "hidden lg:block")}>
          {selected ? (
            <ReadingPane key={`${selected.kind}:${selected.id}`} id={selected.id} kind={selected.kind} onBack={() => setSelected(null)} onChanged={refresh} />
          ) : (
            <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-xl border border-dashed text-sm text-muted-foreground">
              <Mail className="size-8 text-slate-300" />
              Pick an email to read it.
              {canCompose && (
                <Button variant="outline" size="sm" onClick={() => openCompose({ mode: "new" })}>
                  <Pencil /> Write a new email
                </Button>
              )}
            </div>
          )}
        </section>
      </div>

      {compose && <ComposeWindow key={compose.key} request={compose} onClose={() => setCompose(null)} />}
    </div>
  );
}
