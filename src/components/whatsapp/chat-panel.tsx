"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict, isSameDay } from "date-fns";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  Loader2,
  MapPin,
  Reply,
  ShieldAlert,
  StickyNote,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { LEAD_STATUS_META } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Composer } from "./composer";
import type { ChatMessage, ConversationDetail, Employee } from "./types";

export function ChatPanel({ id, onBack, employees }: { id: string; onBack: () => void; employees: Employee[] }) {
  const qc = useQueryClient();
  const { me, isAdmin } = useMe();
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [olderHasMore, setOlderHasMore] = useState<boolean | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const detail = useQuery({
    queryKey: ["wa-conversation", id],
    queryFn: () => api.get<ConversationDetail>(`/api/whatsapp/conversations/${id}`),
    refetchInterval: 60_000,
  });
  const d = detail.data;
  const c = d?.conversation;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["wa-conversation", id] });
    qc.invalidateQueries({ queryKey: ["wa-conversations"] });
    qc.invalidateQueries({ queryKey: ["nav-counts"] });
  };

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/api/whatsapp/conversations/${id}`, body),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });

  // Opening a chat marks it read (and sends blue ticks when you're the one handling it).
  const unread = c?.unreadCount ?? 0;
  useEffect(() => {
    if (unread > 0) patch.mutate({ read: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread, id]);

  const loadOlder = useMutation({
    mutationFn: () => {
      const first = older[0] ?? d?.messages[0];
      return api.get<ConversationDetail>(`/api/whatsapp/conversations/${id}?before=${first?.id ?? ""}`);
    },
    onSuccess: (r) => {
      stickToBottom.current = false;
      setOlder((o) => [...r.messages, ...o]);
      setOlderHasMore(r.hasMore);
    },
    onError: (e) => toast.error(e.message),
  });

  const messages = [...older, ...(d?.messages ?? [])];
  const hasMore = olderHasMore ?? d?.hasMore ?? false;
  const lastId = d?.messages.at(-1)?.id;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [lastId, d?.messages.length]);

  if (detail.isLoading) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-12" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (!d || !c) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-sm text-muted-foreground">
        <AlertCircle className="size-6" />
        {detail.error?.message ?? "Chat not found."}
        <Button variant="outline" size="sm" onClick={onBack}>
          Back to chats
        </Button>
      </div>
    );
  }

  const assigneeOptions = [{ value: "", label: "Unassigned" }, ...employees.map((u) => ({ value: u._id, label: u.name }))];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <header className="flex flex-wrap items-center gap-3 border-b px-3 py-2.5">
        <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={onBack} aria-label="Back to chats">
          <ArrowLeft />
        </Button>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-green-100 text-sm font-semibold text-green-800">
          {c.name.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "#"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
            <span className="truncate">{c.name}</span>
            {d.lead && (
              <Link href={`/leads/${d.lead.id}`} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset hover:underline", LEAD_STATUS_META[d.lead.status].className)}>
                Lead · {LEAD_STATUS_META[d.lead.status].label}
              </Link>
            )}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {c.waId}
            {c.profileName && c.profileName !== c.name ? ` · “${c.profileName}”` : ""} · via {c.account?.displayPhone ?? c.account?.name ?? "removed number"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin ? (
            <SimpleSelect
              className="h-8 w-44"
              aria-label="Assigned employee"
              value={c.assignee?.id ?? ""}
              onChange={(v) => patch.mutate({ assignedUser: v || null })}
              options={c.assignee && !employees.some((e) => e._id === c.assignee!.id) ? [...assigneeOptions, { value: c.assignee.id, label: c.assignee.name }] : assigneeOptions}
            />
          ) : !c.assignee ? (
            <Button size="sm" variant="outline" onClick={() => patch.mutate({ assignedUser: me?.id })}>
              <UserCheck /> Take this chat
            </Button>
          ) : (
            <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">{c.assignee.id === me?.id ? "Assigned to you" : c.assignee.name}</span>
          )}
          {c.canReply && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={c.status === "ARCHIVED" ? "Unarchive" : "Archive"}
              title={c.status === "ARCHIVED" ? "Unarchive" : "Archive"}
              onClick={() => patch.mutate({ archived: c.status !== "ARCHIVED" })}
            >
              {c.status === "ARCHIVED" ? <ArchiveRestore /> : <Archive />}
            </Button>
          )}
        </div>
      </header>

      {d.consent.optedOut && (
        <div className="flex items-center gap-2 border-b bg-rose-50 px-4 py-2 text-xs text-rose-800">
          <ShieldAlert className="size-4" /> This customer opted out of WhatsApp. You can&apos;t message them until they write to you again (e.g. “START”).
        </div>
      )}

      {/* Messages */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto bg-[#f6f4ef] px-3 py-4 sm:px-6"
      >
        {hasMore && (
          <div className="pb-2 text-center">
            <Button size="sm" variant="outline" className="bg-white" disabled={loadOlder.isPending} onClick={() => loadOlder.mutate()}>
              {loadOlder.isPending && <Loader2 className="animate-spin" />} Load older messages
            </Button>
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || !isSameDay(new Date(prev.at), new Date(m.at));
          return (
            <div key={m.id}>
              {newDay && (
                <div className="my-3 text-center">
                  <span className="rounded-md bg-white/80 px-2 py-1 text-[11px] text-muted-foreground shadow-xs">{format(new Date(m.at), "EEE, d MMM yyyy")}</span>
                </div>
              )}
              <Bubble m={m} onReply={c.canReply && m.providerMessageId && m.direction !== "NOTE" ? () => setReplyTo(m) : undefined} />
            </div>
          );
        })}
        {!messages.length && <p className="py-10 text-center text-sm text-muted-foreground">No messages yet.</p>}
      </div>

      <Composer conversation={c} replyTo={replyTo} onClearReply={() => setReplyTo(null)} onSent={() => ((stickToBottom.current = true), setReplyTo(null), refresh())} disabledReason={d.consent.optedOut ? "Opted out" : null} />
    </div>
  );
}

function Ticks({ m }: { m: ChatMessage }) {
  if (m.direction !== "OUT") return null;
  if (m.status === "FAILED") return <AlertCircle className="size-3.5 text-rose-600" aria-label="Failed" />;
  if (m.status === "READ") return <CheckCheck className="size-3.5 text-sky-500" aria-label="Read" />;
  if (m.status === "DELIVERED") return <CheckCheck className="size-3.5 text-slate-400" aria-label="Delivered" />;
  if (m.status === "SENT") return <Check className="size-3.5 text-slate-400" aria-label="Sent" />;
  return <Clock className="size-3 text-slate-400" aria-label="Sending" />;
}

function Bubble({ m, onReply }: { m: ChatMessage; onReply?: () => void }) {
  const quoted = m.quote;
  const time = format(new Date(m.at), "HH:mm");
  if (m.direction === "NOTE") {
    return (
      <div className="mx-auto my-2 max-w-[85%] rounded-lg border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
        <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold tracking-wide uppercase">
          <StickyNote className="size-3" /> Internal note · {m.sentBy ?? "Someone"} · {time}
        </p>
        <p className="whitespace-pre-wrap">{m.text}</p>
      </div>
    );
  }
  if (m.type === "reaction") {
    return (
      <div className={cn("flex", m.direction === "OUT" ? "justify-end" : "justify-start")}>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs text-muted-foreground shadow-xs" title={quoted?.text ?? undefined}>
          {m.reaction || "Removed reaction"} {quoted ? `to “${quoted.text.slice(0, 40)}”` : ""} · {time}
        </span>
      </div>
    );
  }
  const out = m.direction === "OUT";
  return (
    <div className={cn("group flex items-end gap-1", out ? "justify-end" : "justify-start")}>
      {out && onReply && <ReplyButton onClick={onReply} />}
      <div className={cn("max-w-[78%] rounded-lg px-2.5 py-1.5 text-sm shadow-xs", out ? "rounded-br-sm bg-[#d9fdd3]" : "rounded-bl-sm bg-white", m.status === "FAILED" && "ring-1 ring-rose-300")}>
        {quoted && (
          <div className={cn("mb-1 rounded border-l-4 bg-black/5 px-2 py-1 text-xs text-slate-600", quoted.direction === "OUT" ? "border-green-600" : "border-sky-500")}>
            <span className="line-clamp-2">{quoted.text}</span>
          </div>
        )}
        {m.template && <p className="mb-0.5 text-[11px] font-medium text-green-800">Template · {m.template.name}</p>}
        <MessageBody m={m} />
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-slate-500">
          {out && m.sentBy && <span className="mr-1">{m.sentBy}</span>}
          {time}
          <Ticks m={m} />
        </p>
        {m.status === "FAILED" && m.error && <p className="mt-1 text-[11px] text-rose-700">{m.error}</p>}
      </div>
      {!out && onReply && <ReplyButton onClick={onReply} />}
    </div>
  );
}

function ReplyButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mb-1 rounded-full p-1 text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-white hover:text-slate-700 focus:opacity-100" aria-label="Reply">
      <Reply className="size-4" />
    </button>
  );
}

function MessageBody({ m }: { m: ChatMessage }) {
  const src = `/api/whatsapp/media/${m.id}`;
  if (m.media) {
    const caption = m.media.caption ?? (m.type !== "document" ? m.text : null);
    return (
      <div className="space-y-1">
        {m.type === "image" || m.type === "sticker" ? (
          <a href={src} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated proxy, not optimisable */}
            <img src={src} alt={caption ?? "Image"} loading="lazy" className={cn("rounded-md object-cover", m.type === "sticker" ? "size-32" : "max-h-72 max-w-full")} />
          </a>
        ) : m.type === "audio" ? (
          <audio controls preload="none" src={src} className="max-w-64" />
        ) : m.type === "video" ? (
          <video controls preload="none" src={src} className="max-h-72 max-w-full rounded-md" />
        ) : (
          <a href={`${src}?download=1`} className="flex items-center gap-2 rounded-md bg-black/5 px-2 py-2 hover:bg-black/10">
            <FileText className="size-5 shrink-0 text-slate-600" />
            <span className="min-w-0 flex-1 truncate">{m.media.filename ?? "Document"}</span>
            <Download className="size-4 text-slate-500" />
          </a>
        )}
        {caption && <p className="whitespace-pre-wrap">{caption}</p>}
      </div>
    );
  }
  if (m.type === "location" && m.location) {
    const { latitude, longitude, name, address } = m.location;
    return (
      <a href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`} target="_blank" rel="noreferrer" className="flex items-start gap-2 hover:underline">
        <MapPin className="mt-0.5 size-4 text-rose-600" />
        <span>
          {name ?? "Location"}
          {address && <span className="block text-xs text-muted-foreground">{address}</span>}
        </span>
      </a>
    );
  }
  if (m.type === "unsupported") return <p className="text-muted-foreground italic">This message type isn&apos;t supported by the WhatsApp Cloud API{m.text ? ` (${m.text})` : ""}.</p>;
  return <p className="break-words whitespace-pre-wrap">{m.text}</p>;
}

export function WindowBadge({ open, expiresAt }: { open: boolean; expiresAt: string | null }) {
  return open && expiresAt ? (
    <span className="text-xs text-green-700">24h window open · closes in {formatDistanceToNowStrict(new Date(expiresAt))}</span>
  ) : (
    <span className="text-xs text-amber-700">24h window closed · send an approved template</span>
  );
}
