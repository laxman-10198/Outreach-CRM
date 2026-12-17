import { Activity, BarChart3, Building2, CalendarClock, Inbox, KeyRound, LayoutDashboard, Layers, Mail, Megaphone, MessageCircle, MessagesSquare, Receipt, Search, Settings, ShieldCheck, Users } from "lucide-react";
import type { Feature } from "@/lib/constants";
import type { Me } from "@/lib/types";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Users;
  badge?: "leads" | "followups" | "inbox" | "whatsapp";
  /** Hidden unless the Company Admin enabled this feature for the user. */
  feature?: Feature;
  superAdminOnly?: boolean;
  /** Super Admin and Company Admins. */
  adminOnly?: boolean;
};

export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/companies", label: "Companies", icon: Building2, superAdminOnly: true },
  { href: "/users", label: "Users", icon: ShieldCheck, adminOnly: true },
  { href: "/lead-search", label: "Lead Search", icon: Search, feature: "lead_search" },
  { href: "/leads", label: "Leads", icon: Users, badge: "leads", feature: "leads" },
  { href: "/whatsapp-inbox", label: "WhatsApp Inbox", icon: MessagesSquare, badge: "whatsapp", feature: "whatsapp" },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone, feature: "campaigns" },
  { href: "/inbox", label: "Email Inbox", icon: Inbox, badge: "inbox", feature: "email" },
  { href: "/email", label: "Email", icon: Mail, feature: "email" },
  { href: "/whatsapp", label: "WhatsApp Settings", icon: MessageCircle, feature: "whatsapp" },
  { href: "/templates", label: "Templates", icon: Layers, feature: "templates" },
  { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock, badge: "followups", feature: "follow_ups" },
  { href: "/activity", label: "Activity", icon: Activity, feature: "activity" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, feature: "analytics" },
  { href: "/billing", label: "Billing", icon: Receipt, adminOnly: true },
  { href: "/credentials", label: "Keys & Credentials", icon: KeyRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function canUseNavItem(item: NavItem, me: Me | undefined) {
  if (!me) return !item.feature && !item.superAdminOnly && !item.adminOnly;
  if (me.role === "SUPER_ADMIN") {
    // Everything except features held back from the Super Admin (Lead Search): their list leaves those out.
    return item.superAdminOnly || item.adminOnly || !item.feature || me.features.includes(item.feature);
  }
  if (item.superAdminOnly) return false;
  if (me.role === "COMPANY_ADMIN") return true;
  if (item.adminOnly) return false;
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
