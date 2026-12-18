"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ChevronDown, CircleHelp, KeyRound, LogOut, Menu, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { ROLE_LABEL } from "@/lib/constants";
import { formatDistanceToNow } from "date-fns";
import { LogoMark } from "./logo";

type DueFollowUp = { _id: string; title: string; dueAt: string; lead?: { _id: string; name: string } };
type Notice = { id: string; type: string; title: string; body: string | null; link: string | null; read: boolean; at: string };

function companyInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase();
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { me, has, isSuperAdmin } = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: due } = useQuery({
    queryKey: ["followups-due-bell"],
    queryFn: () => api.get<{ items: DueFollowUp[]; total: number }>("/api/follow-ups?range=today&pageSize=6"),
    enabled: has("follow_ups"),
    refetchInterval: 60_000,
  });
  const notices = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get<{ items: Notice[]; unread: number }>("/api/notifications"),
    enabled: !!me,
    refetchInterval: 120_000,
  });
  const markRead = async (ids?: string[]) => {
    await api.post("/api/notifications", { ids }).catch(() => undefined);
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };
  const unread = notices.data?.unread ?? 0;
  const initials = me?.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() ?? "··";

  async function logout() {
    await api.post("/api/auth/logout");
    qc.clear();
    router.replace("/login");
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-white/95 px-3 backdrop-blur sm:px-5">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="Open menu">
        <Menu />
      </Button>
      {/* Only the Super Admin works as Laximo Tech Solutions; everyone else sees their own company. */}
      <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5">
        {!me ? (
          <span className="size-9 shrink-0 animate-pulse rounded-lg bg-slate-100" />
        ) : isSuperAdmin || !me.companyName ? (
          <>
            <LogoMark />
            <div className="hidden leading-tight sm:block">
              <div className="text-[17px] font-bold tracking-tight text-[#0f2a4a]">Laximo Tech Solutions</div>
              <div className="text-[11px] text-slate-500">AI · Software · Cloud · Web · Mobile · Digital Marketing</div>
            </div>
          </>
        ) : (
          <>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#0ea5b7] to-[#1e3a8a] text-sm font-bold text-white">
              {companyInitials(me.companyName)}
            </span>
            <div className="hidden min-w-0 leading-tight sm:block">
              <div className="max-w-[16rem] truncate text-[17px] font-bold tracking-tight text-[#0f2a4a]">{me.companyName}</div>
              <div className="text-[11px] text-slate-500">Company Workspace</div>
            </div>
          </>
        )}
      </Link>
      <div className="mx-3 hidden h-9 w-px bg-slate-200 lg:block" />
      <div className="hidden items-center gap-2.5 lg:flex">
        <Users className="size-6 text-[#0f2a4a]" />
        <div className="leading-tight">
          <div className="text-[15px] font-semibold text-[#0f2a4a]">Lead Generation &amp; Outreach CRM</div>
          <div className="text-[11px] text-slate-500">Discover Businesses · Collect Contacts · Run Campaigns · Track Results</div>
        </div>
      </div>

      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <Popover>
          <PopoverTrigger render={<Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications (${unread} unread)` : "Notifications"} />}>
            <Bell />
            {unread > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-rose-500 px-1 text-[11px] leading-5 font-semibold text-white ring-2 ring-white">{unread > 99 ? "99+" : unread}</span>
            ) : (
              !!due?.total && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-amber-500 ring-2 ring-white" />
            )}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-96 p-0">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <span className="text-sm font-semibold">Notifications</span>
              {unread > 0 && (
                <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => markRead()}>
                  Mark all read
                </button>
              )}
            </div>
            {notices.data?.items.length ? (
              <ul className="max-h-72 divide-y overflow-y-auto">
                {notices.data.items.map((n) => (
                  <li key={n.id}>
                    <Link
                      href={n.link ?? "#"}
                      onClick={() => !n.read && markRead([n.id])}
                      className={`flex gap-2 px-3 py-2 text-sm hover:bg-muted ${n.read ? "" : "bg-sky-50/60"}`}
                    >
                      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-sky-500"}`} />
                      <span className="min-w-0">
                        <span className="block font-medium text-slate-800">{n.title}</span>
                        {n.body && <span className="block truncate text-xs text-muted-foreground">{n.body}</span>}
                        <span className="block text-[11px] text-muted-foreground">{formatDistanceToNow(new Date(n.at), { addSuffix: true })}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-4 text-center text-sm text-muted-foreground">No notifications yet.</p>
            )}
            {has("follow_ups") && (
              <>
                <div className="border-y bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Follow-ups due today</div>
                {due?.items.length ? (
                  <ul className="max-h-48 divide-y overflow-y-auto">
                    {due.items.map((f) => (
                      <li key={f._id}>
                        <Link href={f.lead ? `/leads/${f.lead._id}` : "/follow-ups"} className="block px-3 py-2 text-sm hover:bg-muted">
                          <div className="font-medium text-slate-800">{f.title}</div>
                          <div className="text-xs text-muted-foreground">
                            {f.lead?.name} · {formatDistanceToNow(new Date(f.dueAt), { addSuffix: true })}
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-3 py-3 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>
                )}
                <Link href="/follow-ups" className="block border-t px-3 py-2 text-center text-sm font-medium text-primary hover:bg-muted">
                  View all follow-ups
                </Link>
              </>
            )}
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label="Help" />}>
            <CircleHelp />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 text-sm">
            <p className="mb-2 font-semibold">Quick start</p>
            <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
              <li>Connect a sender in Email or WhatsApp.</li>
              <li>Search businesses in Lead Search.</li>
              <li>Select results and add them to the CRM.</li>
              <li>Create a campaign and track replies.</li>
            </ol>
          </PopoverContent>
        </Popover>
        <DropdownMenu>
          <DropdownMenuTrigger render={<button className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 hover:bg-muted" />}>
            <span className="flex size-10 items-center justify-center rounded-full bg-[#0f4c5c] text-sm font-semibold text-white">{initials}</span>
            <span className="hidden text-left leading-tight md:block">
              <span className="block text-sm font-semibold text-slate-800">{me?.name ?? "…"}</span>
              <span className="block text-xs text-slate-500">{me ? ROLE_LABEL[me.role] : ""}</span>
            </span>
            <ChevronDown className="hidden size-4 text-slate-500 md:block" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{me?.email}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push("/settings")}>
              <KeyRound /> Account &amp; security
            </DropdownMenuItem>
            <DropdownMenuItem onClick={logout} variant="destructive">
              <LogOut /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
