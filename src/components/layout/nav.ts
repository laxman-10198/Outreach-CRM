import { Activity, BarChart3, CalendarClock, KeyRound, LayoutDashboard, Layers, Mail, Megaphone, MessageCircle, Search, Settings, ShieldCheck, Users } from "lucide-react";
import type { Feature } from "@/lib/constants";
import type { Me } from "@/lib/types";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Users;
  badge?: "leads" | "followups";
  /** Hidden unless the Super Admin enabled this feature for the user. */
  feature?: Feature;
  superAdminOnly?: boolean;
};

export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/users", label: "Users", icon: ShieldCheck, superAdminOnly: true },
  { href: "/lead-search", label: "Lead Search", icon: Search, feature: "lead_search" },
  { href: "/leads", label: "Leads", icon: Users, badge: "leads", feature: "leads" },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone, feature: "campaigns" },
  { href: "/email", label: "Email", icon: Mail, feature: "email" },
  { href: "/whatsapp", label: "WhatsApp", icon: MessageCircle, feature: "whatsapp" },
  { href: "/templates", label: "Templates", icon: Layers, feature: "templates" },
  { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock, badge: "followups", feature: "follow_ups" },
  { href: "/activity", label: "Activity", icon: Activity, feature: "activity" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, feature: "analytics" },
  { href: "/credentials", label: "Keys & Credentials", icon: KeyRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function canUseNavItem(item: NavItem, me: Me | undefined) {
  if (!me) return !item.feature && !item.superAdminOnly;
  if (me.role === "SUPER_ADMIN") return true;
  if (item.superAdminOnly) return false;
  return !item.feature || me.features.includes(item.feature);
}

/**
 * Whether the current user may open this page. A single lead (/leads/:id) stays reachable from
 * follow-ups, activity and campaigns even without the Leads feature — the API only returns their own leads.
 */
export function canOpenPath(pathname: string, me: Me | undefined) {
  if (/^\/leads\/[a-f\d]{24}$/i.test(pathname)) return true;
  const item = NAV.filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  return !item || canUseNavItem(item, me);
}
