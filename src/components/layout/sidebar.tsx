"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Bot, Check } from "lucide-react";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { NAV, canUseNavItem } from "./nav";

type Counts = { leads: number; followups: number; inbox: number; whatsapp: number };

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { me, has } = useMe();
  const showLeads = has("leads");
  const showFollowUps = has("follow_ups");
  const showInbox = has("email");
  const showWhatsapp = has("whatsapp");
  const { data } = useQuery({
    queryKey: ["nav-counts", showLeads, showFollowUps, showInbox, showWhatsapp],
    queryFn: async (): Promise<Counts> => {
      const [l, f, i, w] = await Promise.all([
        showLeads ? api.get<{ total: number }>("/api/leads?pageSize=1") : null,
        showFollowUps ? api.get<{ total: number }>("/api/follow-ups?range=today&pageSize=1") : null,
        showInbox ? api.get<{ unread: number }>("/api/inbox/count").catch(() => null) : null,
        showWhatsapp ? api.get<{ unread: number }>("/api/whatsapp/conversations?view=unread&pageSize=1").catch(() => null) : null,
      ]);
      return { leads: l?.total ?? 0, followups: f?.total ?? 0, inbox: i?.unread ?? 0, whatsapp: w?.unread ?? 0 };
    },
    enabled: !!me,
    refetchInterval: 60_000,
  });

  return (
    <nav className="flex h-full flex-col bg-sidebar text-sidebar-foreground" aria-label="Main">
      <ul className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
        {NAV.filter((item) => canUseNavItem(item, me)).map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const count = item.badge ? data?.[item.badge] : undefined;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-medium transition-colors",
                  active ? "bg-sidebar-primary text-white shadow-sm" : "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-white",
                )}
              >
                <item.icon className="size-[18px] shrink-0" />
                <span className="flex-1">{item.label}</span>
                {count ? (
                  <span className={cn("rounded-full px-2 py-0.5 text-xs tabular-nums", active ? "bg-white/20" : item.badge === "followups" ? "bg-amber-400/90 text-slate-900" : item.badge === "inbox" ? "bg-sky-400/90 text-slate-900" : item.badge === "whatsapp" ? "bg-green-400/90 text-slate-900" : "bg-white/15")}>
                    {count.toLocaleString()}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="m-3 hidden rounded-xl bg-gradient-to-br from-teal-500/30 via-sky-600/20 to-transparent p-4 ring-1 ring-white/10 lg:block">
        <div className="mb-2 flex items-start justify-between">
          <p className="text-[15px] font-semibold leading-snug text-white">
            AI-Powered
            <br />
            Lead Generation
          </p>
          <Bot className="size-8 text-teal-200" />
        </div>
        <ul className="space-y-1.5 text-[13px] text-sidebar-foreground/90">
          {["Find Businesses", "Get Contact Details", "Remove Duplicates", "Run Smart Campaigns"].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <Check className="size-3.5 text-emerald-300" /> {t}
            </li>
          ))}
        </ul>
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 px-6 pb-4 text-xs text-sidebar-foreground/60">
        {[
          ["/help", "Help & support"],
          ["/privacy", "Privacy"],
          ["/terms", "Terms"],
        ].map(([href, label]) => (
          <Link key={href} href={href} target="_blank" className="hover:text-white hover:underline">
            {label}
          </Link>
        ))}
      </p>
    </nav>
  );
}
