import Link from "next/link";
import { format, formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  Ban,
  CalendarCheck,
  CalendarPlus,
  CheckCheck,
  Clock,
  Eye,
  GitMerge,
  Mail,
  MailCheck,
  MailX,
  Megaphone,
  MessageCircle,
  MessageSquareReply,
  Pencil,
  RefreshCw,
  StickyNote,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { ActivityType } from "@/lib/constants";
import type { ActivityItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const ICON: Record<ActivityType, { icon: LucideIcon; tone: string }> = {
  LEAD_CREATED: { icon: UserPlus, tone: "bg-sky-100 text-sky-700" },
  LEAD_MERGED: { icon: GitMerge, tone: "bg-violet-100 text-violet-700" },
  LEAD_UPDATED: { icon: Pencil, tone: "bg-slate-100 text-slate-600" },
  LEAD_ASSIGNED: { icon: UserPlus, tone: "bg-indigo-100 text-indigo-700" },
  STATUS_CHANGED: { icon: RefreshCw, tone: "bg-indigo-100 text-indigo-700" },
  NOTE_ADDED: { icon: StickyNote, tone: "bg-yellow-100 text-yellow-800" },
  EMAIL_SCHEDULED: { icon: Clock, tone: "bg-sky-100 text-sky-700" },
  EMAIL_SENT: { icon: Mail, tone: "bg-sky-100 text-sky-700" },
  EMAIL_DELIVERED: { icon: MailCheck, tone: "bg-emerald-100 text-emerald-700" },
  EMAIL_OPENED: { icon: Eye, tone: "bg-teal-100 text-teal-700" },
  EMAIL_FAILED: { icon: MailX, tone: "bg-rose-100 text-rose-700" },
  EMAIL_BOUNCED: { icon: AlertTriangle, tone: "bg-rose-100 text-rose-700" },
  WHATSAPP_SCHEDULED: { icon: Clock, tone: "bg-green-100 text-green-700" },
  WHATSAPP_SENT: { icon: MessageCircle, tone: "bg-green-100 text-green-700" },
  WHATSAPP_DELIVERED: { icon: CheckCheck, tone: "bg-green-100 text-green-700" },
  WHATSAPP_READ: { icon: CheckCheck, tone: "bg-sky-100 text-sky-700" },
  WHATSAPP_FAILED: { icon: AlertTriangle, tone: "bg-rose-100 text-rose-700" },
  CUSTOMER_REPLIED: { icon: MessageSquareReply, tone: "bg-emerald-100 text-emerald-700" },
  OPTED_OUT: { icon: Ban, tone: "bg-rose-100 text-rose-700" },
  FOLLOW_UP_CREATED: { icon: CalendarPlus, tone: "bg-amber-100 text-amber-800" },
  FOLLOW_UP_COMPLETED: { icon: CalendarCheck, tone: "bg-emerald-100 text-emerald-700" },
  CAMPAIGN_ADDED: { icon: Megaphone, tone: "bg-violet-100 text-violet-700" },
};

export function ActivityTimeline({ items, loading, showLead }: { items: ActivityItem[]; loading?: boolean; showLead?: boolean }) {
  if (loading) return <div className="space-y-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>;
  if (!items.length) return <p className="py-8 text-center text-sm text-muted-foreground">No activity yet.</p>;
  return (
    <ol className="relative space-y-5 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-border">
      {items.map((a) => {
        const m = ICON[a.type] ?? ICON.LEAD_UPDATED;
        return (
          <li key={a._id} className="relative flex gap-3">
            <span className={cn("relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card", m.tone)}>
              <m.icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-sm font-medium text-slate-800">
                  {a.title}
                  {showLead && a.lead && (
                    <>
                      {" · "}
                      <Link href={`/leads/${a.lead._id}`} className="text-primary hover:underline">
                        {a.lead.name}
                      </Link>
                    </>
                  )}
                </p>
                <time className="text-xs text-muted-foreground" dateTime={a.createdAt} title={format(new Date(a.createdAt), "PPpp")}>
                  {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                </time>
              </div>
              {a.description && <p className="mt-0.5 text-sm break-words whitespace-pre-wrap text-slate-600">{a.description}</p>}
              {a.user && <p className="mt-0.5 text-xs text-muted-foreground">by {a.user.name}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
