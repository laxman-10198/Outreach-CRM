"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, isThisYear, isToday } from "date-fns";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  File,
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
  X,
} from "lucide-react";
import { toast } from "sonner";
import { SimpleSelect } from "@/components/common/simple-select";
import { ComposeWindow } from "@/components/mail/compose-window";
import { MailboxProfile } from "@/components/mail/mailbox-profile";
import { ReadingPane } from "@/components/mail/reading-pane";
import type { ComposeRequest, DraftData, Folder, MailKind, MailList, MailRow } from "@/components/mail/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const FOLDERS: { id: Folder; label: string; icon: typeof Inbox }[] = [
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "starred", label: "Starred", icon: Star },
  { id: "drafts", label: "Drafts", icon: File },
  { id: "sent", label: "Sent", icon: Send },
  { id: "trash", label: "Trash", icon: Trash2 },
];

const EMPTY: Record<Folder, string> = {
  inbox: "Your inbox is empty. New mail shows up here a few minutes after it arrives.",
  starred: "No starred emails. Star the ones you want to find quickly.",
  drafts: "No drafts. Emails you start writing are saved here automatically.",
  sent: "Nothing sent yet. Click Compose to write your first email.",
  trash: "Trash is empty.",
};

const listTime = (d: string) => {
  const t = new Date(d);
  return isToday(t) ? format(t, "h:mm a") : isThisYear(t) ? format(t, "MMM d") : format(t, "d/M/yy");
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
  if (unreadOnly && (folder === "inbox" || folder === "starred")) params.set("unread", "1");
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
      if (!r.queued) return toast.info("No mailboxes to check. Connect one under Email first.");
      toast.success("Checking your mailboxes for new mail…");
      setTimeout(refresh, 8000);
      setTimeout(refresh, 20000);
    },
    onError: (e) => toast.error(e.message),
  });
  const kindOfFolder = folder === "sent" ? "out" : folder === "drafts" ? "draft" : "in";
  const bulk = useMutation({
    mutationFn: (action: Bulk) => api.post<{ count: number }>("/api/inbox/bulk", { kind: kindOfFolder, ids: [...checked], action }),
    onSuccess: (r, action) => {
      const n = r.count;
      const msg: Record<Bulk, string> = {
        read: `${n} marked as read`,
        unread: `${n} marked as unread`,
        star: `${n} starred`,
        unstar: `${n} unstarred`,
        trash: folder === "sent" ? `${n} removed from Sent` : folder === "drafts" ? `${n} draft(s) discarded` : `${n} moved to Trash`,
        restore: `${n} moved back to the Inbox`,
        delete_forever: `${n} deleted forever`,
      };
      toast.success(msg[action]);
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
  const openDraft = useMutation({
    mutationFn: (id: string) => api.get<DraftData>(`/api/inbox/drafts/${id}`),
    onSuccess: (d) => openCompose({ mode: d.mode, draft: d }),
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
    // The window being replaced keeps its draft: it was saved as it was written.
    setCompose({ ...req, key: Date.now() });
  };
  const openRow = (r: MailRow) => {
    if (r.kind === "draft") return openDraft.mutate(r.id);
    setSelected({ id: r.id, kind: r.kind });
  };
  const toggle = (id: string, on: boolean) =>
    setChecked((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  const folderNav = (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {FOLDERS.map((f) => {
        const count = f.id === "inbox" ? counts?.unread : f.id === "drafts" ? counts?.drafts : f.id === "trash" ? counts?.trash : undefined;
        const active = folder === f.id;
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => go(f.id)}
            className={cn(
              "flex h-8 shrink-0 items-center gap-4 rounded-full px-4 text-sm transition-colors lg:pl-6",
              active ? "bg-sky-100 font-semibold text-slate-900" : "text-slate-700 hover:bg-slate-200/60",
              !active && f.id === "inbox" && !!count && "font-semibold text-slate-900",
            )}
          >
            <f.icon className={cn("size-4", f.id === "starred" && active && "fill-current")} />
            <span className="flex-1 text-left">{f.label}</span>
            {!!count && <span className={cn("text-xs", f.id === "inbox" ? "font-semibold" : "text-muted-foreground")}>{count.toLocaleString()}</span>}
          </button>
        );
      })}
    </nav>
  );

  const toolbar = (
    <div className="flex min-h-12 items-center gap-1 border-b px-3">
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
                size="sm"
                className="text-rose-600"
                onClick={() => confirm(`Delete ${checked.size} email(s) forever? This can't be undone.`) && bulk.mutate("delete_forever")}
              >
                <Trash2 /> Delete forever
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
              <Trash2 />
            </Button>
          ) : folder === "drafts" ? (
            <Button variant="ghost" size="sm" onClick={() => confirm(`Discard ${checked.size} draft(s)?`) && bulk.mutate("trash")}>
              <Trash2 /> Discard drafts
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="icon-sm" title="Delete" aria-label="Delete" onClick={() => bulk.mutate("trash")}>
                <Trash2 />
              </Button>
              <Button variant="ghost" size="icon-sm" title="Mark as read" aria-label="Mark as read" onClick={() => bulk.mutate("read")}>
                <MailCheck />
              </Button>
              <Button variant="ghost" size="icon-sm" title="Mark as unread" aria-label="Mark as unread" onClick={() => bulk.mutate("unread")}>
                <MailOpen />
              </Button>
              <Button variant="ghost" size="icon-sm" title="Star" aria-label="Star" onClick={() => bulk.mutate("star")}>
                <Star />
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
              className={cn("ml-1 rounded-full border px-3 py-0.5 text-xs", unreadOnly ? "border-sky-300 bg-sky-100 text-slate-900" : "text-muted-foreground hover:bg-muted")}
            >
              Unread
            </button>
          )}
        </>
      )}
      <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
        {total > 0 && `${((page - 1) * pageSize + 1).toLocaleString()}–${Math.min(page * pageSize, total).toLocaleString()} of ${total.toLocaleString()}`}
        <Button variant="ghost" size="icon-sm" aria-label="Newer" disabled={page <= 1} onClick={() => (setPage((p) => p - 1), setChecked(new Set()))}>
          <ChevronLeft />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Older" disabled={page >= pages} onClick={() => (setPage((p) => p + 1), setChecked(new Set()))}>
          <ChevronRight />
        </Button>
      </span>
    </div>
  );

  const rows = list.isLoading ? (
    <div className="space-y-px">
      {Array.from({ length: 10 }).map((_, i) => (
        <Skeleton key={i} className="h-10 rounded-none" />
      ))}
    </div>
  ) : !items.length ? (
    <div className="px-6 py-16 text-center text-sm text-muted-foreground">
      <Mail className="mx-auto mb-3 size-10 text-slate-300" />
      {q || unreadOnly ? "No emails match." : EMPTY[folder]}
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
    <ul>
      {items.map((r) => {
        const isChecked = checked.has(r.id);
        const unread = !r.read && r.kind === "in";
        return (
          <li
            key={r.id}
            className={cn(
              "group relative flex items-center gap-1 border-b px-3 transition-shadow hover:z-10 hover:shadow-[inset_1px_0_0_#dadce0,inset_-1px_0_0_#dadce0,0_1px_2px_0_rgba(60,64,67,.3),0_1px_3px_1px_rgba(60,64,67,.15)]",
              isChecked ? "bg-sky-50" : unread ? "bg-white" : "bg-slate-50/80",
            )}
          >
            <Checkbox checked={isChecked} onCheckedChange={(v) => toggle(r.id, Boolean(v))} aria-label="Select" className="mx-1" />
            {r.kind === "in" && folder !== "trash" ? (
              <button type="button" aria-label={r.starred ? "Unstar" : "Star"} onClick={() => star.mutate(r)} className="p-1.5 text-slate-400 hover:text-slate-700">
                <Star className={cn("size-4", r.starred && "fill-amber-400 text-amber-500")} />
              </button>
            ) : (
              <span className="w-7" />
            )}
            <button type="button" onClick={() => openRow(r)} className="flex min-w-0 flex-1 flex-col gap-0.5 py-2 text-left text-sm md:h-10 md:flex-row md:items-center md:gap-4 md:py-0">
              <span className={cn("shrink-0 truncate md:w-52", unread ? "font-bold text-slate-900" : "text-slate-700")}>
                {r.kind === "draft" ? (
                  <>
                    <span className="text-rose-600">Draft</span>
                    {r.email && <span className="ml-1 font-normal text-slate-600">{r.name}</span>}
                  </>
                ) : folder === "sent" ? (
                  `To: ${r.name}`
                ) : (
                  r.name
                )}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {r.campaign && <span className="mr-1.5 rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">Campaign</span>}
                {r.leadId && folder === "inbox" && <span className="mr-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">Lead</span>}
                <span className={cn(unread ? "font-bold text-slate-900" : "text-slate-800")}>{r.subject || "(no subject)"}</span>
                {r.snippet && <span className="text-slate-500"> - {r.snippet}</span>}
              </span>
            </button>
            {r.attachments > 0 && <Paperclip className="size-4 shrink-0 text-slate-500" aria-label="Has attachments" />}
            <span className={cn("w-16 shrink-0 text-right text-xs", unread ? "font-bold text-slate-900" : "text-slate-600")}>{listTime(r.at)}</span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Inbox</h1>

      {/* Top bar: search, check now, the mailbox you're signed in as */}
      <div className="flex items-center gap-3">
        <div className="relative max-w-3xl min-w-0 flex-1">
          <Search className="absolute top-1/2 left-4 size-5 -translate-y-1/2 text-slate-500" />
          <input
            className="h-12 w-full rounded-full bg-slate-200/60 pr-10 pl-12 text-[15px] outline-none placeholder:text-slate-500 focus:bg-white focus:shadow-md"
            placeholder="Search mail"
            aria-label="Search mail"
            value={q}
            onChange={(e) => (setQ(e.target.value), setPage(1), setSelected(null))}
          />
          {q && (
            <button type="button" aria-label="Clear search" className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-slate-500 hover:bg-slate-200" onClick={() => setQ("")}>
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Button variant="ghost" size="icon" title="Check for new mail now" aria-label="Check for new mail now" onClick={() => sync.mutate()} disabled={sync.isPending}>
            <RefreshCw className={cn(sync.isPending && "animate-spin")} />
          </Button>
          {data && <MailboxProfile mailboxes={data.mailboxes} current={account} />}
        </div>
      </div>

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

      <div className="grid items-start gap-3 lg:grid-cols-[232px_1fr]">
        <aside className="space-y-3 lg:sticky lg:top-4">
          {canCompose && (
            <button
              type="button"
              onClick={() => openCompose({ mode: "new" })}
              className="flex h-14 items-center gap-3 rounded-2xl bg-sky-100 px-6 text-sm font-medium text-slate-800 shadow-sm transition hover:shadow-md"
            >
              <Pencil className="size-5" /> Compose
            </button>
          )}
          {folderNav}
          {data && data.mailboxes.length > 1 && (
            <SimpleSelect
              value={account}
              onChange={(v) => (setAccount(v === "all" ? "" : v), setPage(1), setSelected(null))}
              placeholder="All mailboxes"
              className="w-full text-xs"
              options={[{ value: "all", label: "All mailboxes" }, ...data.mailboxes.map((m) => ({ value: m.id, label: m.email }))]}
            />
          )}
        </aside>

        <section className="min-w-0 overflow-hidden rounded-2xl border bg-card">
          {selected ? (
            <ReadingPane key={`${selected.kind}:${selected.id}`} id={selected.id} kind={selected.kind} onBack={() => setSelected(null)} onChanged={refresh} />
          ) : (
            <>
              {toolbar}
              {rows}
              {data && data.mailboxes.length > 0 && (
                <p className="px-4 py-3 text-xs text-muted-foreground">
                  Checked every few minutes ·{" "}
                  {data.mailboxes
                    .filter((m) => m.enabled)
                    .map((m) => `${m.email}${m.lastSyncAt ? ` (${formatDistanceToNow(new Date(m.lastSyncAt), { addSuffix: true })})` : " (not checked yet)"}`)
                    .join(", ") || "reading mail is turned off for all mailboxes"}
                </p>
              )}
            </>
          )}
        </section>
      </div>

      {compose && <ComposeWindow key={compose.key} request={compose} onClose={() => (setCompose(null), refresh())} />}
    </div>
  );
}
