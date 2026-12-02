import { CAMPAIGN_STATUS_META, LEAD_STATUS_META, type CampaignStatus, type LeadStatus, type MessageStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function LeadStatusBadge({ status, className }: { status: LeadStatus; className?: string }) {
  const m = LEAD_STATUS_META[status];
  return <span className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset", m.className, className)}>{m.label}</span>;
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium", CAMPAIGN_STATUS_META[status])}>
      {status === "RUNNING" && <span className="size-1.5 animate-pulse rounded-full bg-emerald-600" />}
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}

const MSG: Record<MessageStatus, string> = {
  PENDING: "bg-slate-100 text-slate-600",
  PROCESSING: "bg-sky-100 text-sky-700",
  SENT: "bg-indigo-100 text-indigo-700",
  DELIVERED: "bg-emerald-100 text-emerald-700",
  READ: "bg-teal-100 text-teal-700",
  FAILED: "bg-rose-100 text-rose-700",
  SKIPPED: "bg-amber-100 text-amber-800",
  CANCELLED: "bg-slate-100 text-slate-500",
};

export function MessageStatusBadge({ status }: { status: MessageStatus }) {
  return <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-medium", MSG[status])}>{status.charAt(0) + status.slice(1).toLowerCase()}</span>;
}

export function ChannelBadge({ channel }: { channel: "EMAIL" | "WHATSAPP" }) {
  return (
    <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-medium", channel === "EMAIL" ? "bg-sky-50 text-sky-700" : "bg-green-50 text-green-700")}>
      {channel === "EMAIL" ? "Email" : "WhatsApp"}
    </span>
  );
}
