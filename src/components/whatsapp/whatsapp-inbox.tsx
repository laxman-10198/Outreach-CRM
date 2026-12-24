"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { format, isToday, isYesterday } from "date-fns";
import { Archive, Filter, Inbox, MailOpen, MessagesSquare, Search, UserRound, UserRoundX, X } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useDebounce } from "@/hooks/use-debounce";
import { useMe } from "@/hooks/use-me";
import { useWhatsappAccounts } from "@/hooks/use-resources";
import { api, qs } from "@/lib/api-client";
import { LEAD_STATUSES, LEAD_STATUS_META, type WaInboxView } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { ChatPanel } from "./chat-panel";
import { NewMessageButton } from "@/components/messages/new-message-dialog";
import type { ConversationList, Employee } from "./types";

const VIEWS: { key: WaInboxView; label: string; icon: typeof Inbox }[] = [
  { key: "all", label: "All", icon: Inbox },
  { key: "unread", label: "Unread", icon: MailOpen },
  { key: "mine", label: "Mine", icon: UserRound },
  { key: "unassigned", label: "Unassigned", icon: UserRoundX },
  { key: "archived", label: "Archived", icon: Archive },
];

export function shortTime(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isToday(d)) return format(d, "HH:mm");
  if (isYesterday(d)) return "Yesterday";
  return format(d, "dd MMM");
}

/** WhatsApp inbox: folders + searchable chat list on the left, the selected chat on the right. */
export function WhatsappInbox() {
  const { me, isAdmin } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selected = params.get("c");

  const [view, setView] = useState<WaInboxView>("all");
  const [q, setQ] = useState("");
  const [inMessages, setInMessages] = useState(false);
  const [employee, setEmployee] = useState("");
  const [account, setAccount] = useState("");
  const [leadStatus, setLeadStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const search = useDebounce(q, 300);
  // Any filter change goes back to page 1.
  const filterKey = JSON.stringify([view, search, inMessages, employee, account, leadStatus, from, to]);
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const setPage = (fn: (p: number) => number) => setPaging({ key: filterKey, page: fn(page) });

  const accounts = useWhatsappAccounts();
  // Employees get only their assigned number back from the API.
  const myNumber = isAdmin ? null : (accounts.data?.[0] ?? null);
  const employees = useQuery({
    queryKey: ["users-min"],
    queryFn: () => api.get<{ items: Employee[] }>("/api/users").then((r) => r.items.filter((u) => u.active && u.role !== "SUPER_ADMIN")),
    enabled: isAdmin,
    staleTime: 60_000,
  });

  const list = useQuery({
    queryKey: ["wa-conversations", view, search, inMessages, employee, account, leadStatus, from, to, page],
    queryFn: () =>
      api.get<ConversationList>(
        `/api/whatsapp/conversations${qs({
          view,
          q: search,
          inMessages: search && inMessages ? "true" : undefined,
          employee,
          account,
          leadStatus,
          from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
          to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
          page,
        })}`,
      ),
    // Real-time events refresh this immediately; polling is only a fallback.
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
  });

  const select = (id: string | null) => {
    const p = new URLSearchParams(params.toString());
    if (id) p.set("c", id);
    else p.delete("c");
    router.replace(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false });
  };

  const activeFilters = [employee, account, leadStatus, from, to].filter(Boolean).length;
  const clearFilters = () => (setEmployee(""), setAccount(""), setLeadStatus(""), setFrom(""), setTo(""));
  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <PageHeader
        title="WhatsApp Inbox"
        description={
          isAdmin
            ? "Every WhatsApp chat in your company. Assign chats to employees; replies always go out from the chat's own number."
            : `Your WhatsApp chats. ${myNumber ? `Your number: ${myNumber.displayPhone ? `${myNumber.name} · ${myNumber.displayPhone}` : myNumber.name}.` : "No WhatsApp number is assigned to you yet: ask your Company Admin."} Replies go out from the chat's own number.`
        }
        actions={<NewMessageButton channel="WHATSAPP" className="bg-green-600 hover:bg-green-600/90" />}
      />

      <div className="grid h-[calc(100vh-13rem)] min-h-[520px] overflow-hidden rounded-xl border bg-card shadow-xs lg:grid-cols-[minmax(300px,380px)_1fr]">
        {/* Chat list */}
        <section className={cn("flex min-h-0 flex-col border-r", selected && "hidden lg:flex")}>
          <div className="space-y-2 border-b p-3">
            <div className="flex gap-1 overflow-x-auto rounded-lg bg-muted p-1 text-[13px]">
              {/* Employees only ever see their own chats: "Mine" would equal "All", and unassigned chats are for admins. */}
              {VIEWS.filter((v) => (isAdmin ? v.key !== "mine" || me?.role !== "SUPER_ADMIN" : v.key !== "mine" && v.key !== "unassigned")).map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => setView(v.key)}
                  className={cn("flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 font-medium", view === v.key ? "bg-white shadow-xs" : "text-muted-foreground hover:text-foreground")}
                >
                  <v.icon className="size-3.5" />
                  {v.label}
                  {v.key === "unread" && !!data?.unread && <span className="rounded-full bg-green-600 px-1.5 text-[11px] text-white">{data.unread}</span>}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" placeholder={inMessages ? "Search names, numbers and messages" : "Search name or number"} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <Popover>
                <PopoverTrigger render={<Button variant="outline" size="icon" className="relative" aria-label="Filters" />}>
                  <Filter />
                  {activeFilters > 0 && <span className="absolute -top-1 -right-1 rounded-full bg-primary px-1.5 text-[10px] text-white">{activeFilters}</span>}
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 space-y-3">
                  <label className="flex items-center justify-between gap-2 text-sm">
                    Also search message text
                    <Switch checked={inMessages} onCheckedChange={setInMessages} />
                  </label>
                  {isAdmin && (
                    <div className="space-y-1">
                      <Label className="text-xs">Employee</Label>
                      <SimpleSelect value={employee} onChange={setEmployee} placeholder="Anyone" options={[{ value: "", label: "Anyone" }, ...(employees.data ?? []).map((u) => ({ value: u._id, label: u.name }))]} />
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label className="text-xs">WhatsApp number</Label>
                    <SimpleSelect
                      value={account}
                      onChange={setAccount}
                      placeholder="All numbers"
                      options={[{ value: "", label: "All numbers" }, ...(accounts.data ?? []).map((a) => ({ value: a._id, label: a.displayPhone ? `${a.name} · ${a.displayPhone}` : a.name }))]}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Lead status</Label>
                    <SimpleSelect value={leadStatus} onChange={setLeadStatus} placeholder="Any status" options={[{ value: "", label: "Any status" }, ...LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_META[s].label }))]} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Last message from</Label>
                      <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">To</Label>
                      <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                    </div>
                  </div>
                  {activeFilters > 0 && (
                    <Button variant="ghost" size="sm" className="w-full" onClick={clearFilters}>
                      <X /> Clear filters
                    </Button>
                  )}
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.isLoading ? (
              <div className="space-y-2 p-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
            ) : !data?.items.length ? (
              <div className="flex flex-col items-center gap-2 px-6 py-16 text-center text-sm text-muted-foreground">
                <MessagesSquare className="size-8 text-slate-300" />
                {search || activeFilters ? "No chats match." : view === "archived" ? "No archived chats." : "No chats yet. Customers' WhatsApp messages and replies to your campaigns appear here."}
              </div>
            ) : (
              <ul className="divide-y">
                {data.items.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => select(c.id)}
                      className={cn("flex w-full gap-3 px-3 py-3 text-left hover:bg-muted/60", selected === c.id && "bg-green-50/70")}
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-green-100 text-sm font-semibold text-green-800">
                        {c.name.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "#"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className={cn("truncate text-sm", c.unreadCount ? "font-semibold text-slate-900" : "font-medium text-slate-800")}>{c.name}</span>
                          <span className={cn("ml-auto shrink-0 text-[11px]", c.unreadCount ? "font-semibold text-green-700" : "text-muted-foreground")}>{shortTime(c.lastMessageAt)}</span>
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">{c.waId}{c.account?.displayPhone ? ` → ${c.account.displayPhone}` : ""}</span>
                        <span className="mt-0.5 flex items-center gap-2">
                          <span className={cn("flex-1 truncate text-[13px]", c.unreadCount ? "text-slate-800" : "text-muted-foreground")}>
                            {c.lastDirection === "OUT" && <span className="text-muted-foreground">You: </span>}
                            {c.lastMessagePreview}
                          </span>
                          {c.unreadCount > 0 && <span className="rounded-full bg-green-600 px-1.5 text-[11px] font-semibold text-white">{c.unreadCount}</span>}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {c.lead && <span className={cn("rounded-full px-1.5 py-0.5 ring-1 ring-inset", LEAD_STATUS_META[c.lead.status].className)}>{LEAD_STATUS_META[c.lead.status].label}</span>}
                          <span className={cn("rounded-full px-1.5 py-0.5", c.assignee ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700")}>{c.assignee ? c.assignee.name : "Unassigned"}</span>
                          {c.windowOpen && <span className="rounded-full bg-green-50 px-1.5 py-0.5 text-green-700">24h open</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
              <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              Page {page} of {pages}
              <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          )}
        </section>

        {/* Chat */}
        <section className={cn("min-h-0", !selected && "hidden lg:block")}>
          {selected ? (
            <ChatPanel key={selected} id={selected} onBack={() => select(null)} employees={employees.data ?? []} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#f6f4ef] text-center text-sm text-muted-foreground">
              <MessagesSquare className="size-10 text-slate-300" />
              Pick a chat to read and reply.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
