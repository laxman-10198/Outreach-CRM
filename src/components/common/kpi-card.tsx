import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const TONES = {
  blue: { card: "bg-sky-50/80 ring-sky-100", icon: "bg-sky-100 text-sky-700" },
  green: { card: "bg-emerald-50/80 ring-emerald-100", icon: "bg-emerald-100 text-emerald-700" },
  purple: { card: "bg-violet-50/80 ring-violet-100", icon: "bg-violet-100 text-violet-700" },
  orange: { card: "bg-orange-50/80 ring-orange-100", icon: "bg-orange-100 text-orange-700" },
  teal: { card: "bg-teal-50/80 ring-teal-100", icon: "bg-teal-100 text-teal-700" },
  lime: { card: "bg-lime-50/80 ring-lime-100", icon: "bg-lime-100 text-lime-700" },
  rose: { card: "bg-rose-50/80 ring-rose-100", icon: "bg-rose-100 text-rose-700" },
} as const;

export function KpiCard({
  icon: Icon,
  value,
  label,
  tone = "blue",
  loading,
  hint,
}: {
  icon: LucideIcon;
  value: number | string | undefined;
  label: string;
  tone?: keyof typeof TONES;
  loading?: boolean;
  hint?: string;
}) {
  const t = TONES[tone];
  return (
    <div className={cn("flex items-center gap-4 rounded-xl px-4 py-3.5 ring-1", t.card)}>
      <div className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", t.icon)}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        {loading ? (
          <Skeleton className="mb-1 h-7 w-16" />
        ) : (
          <div className="text-2xl font-semibold tabular-nums leading-tight text-slate-900">
            {typeof value === "number" ? value.toLocaleString() : (value ?? "—")}
          </div>
        )}
        <div className="truncate text-sm text-slate-600">{label}</div>
        {hint && <div className="truncate text-xs text-muted-foreground">{hint}</div>}
      </div>
    </div>
  );
}
