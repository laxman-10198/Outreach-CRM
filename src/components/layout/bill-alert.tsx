"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BellRing, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type Alert = {
  _id: string;
  number: string;
  totalPaise: number;
  dueAt: string;
  overdue: boolean;
  daysLeft: number;
  unpaid: number;
};

const inr = (p: number) =>
  `₹${(p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });

/**
 * Unpaid bill banner. Before the due date: a reminder the user can hide for the session.
 * After it: a red notice that stays, since Lead Search, adding leads and email are paused.
 */
export function BillAlert() {
  const { me, isCompanyAdmin } = useMe();
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);
  const q = useQuery({
    queryKey: ["bill-alert"],
    queryFn: () =>
      api
        .get<{ alert: Alert | null }>("/api/billing/alert")
        .then((r) => r.alert),
    enabled: Boolean(me) && me?.role !== "SUPER_ADMIN",
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
  });
  const a = q.data;
  if (!a || (hidden && !a.overdue)) return null;

  const daysLeft = a.daysLeft;
  const when = a.overdue
    ? `was due on ${day(a.dueAt)}`
    : daysLeft <= 1
      ? "is due today"
      : `is due by ${day(a.dueAt)} (${daysLeft} days left)`;
  const more = a.unpaid > 1 ? ` You have ${a.unpaid} unpaid bills.` : "";

  return (
    <div
      className={cn(
        "mb-4 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm",
        a.overdue
          ? "border-rose-200 bg-rose-50 text-rose-900"
          : "border-amber-200 bg-amber-50 text-amber-900",
      )}
      role="alert"
    >
      {a.overdue ? (
        <AlertTriangle className="size-5 shrink-0 text-rose-600" />
      ) : (
        <BellRing className="size-5 shrink-0 text-amber-600" />
      )}
      <p className="min-w-0 flex-1">
        <b>
          Bill {a.number} ({inr(a.totalPaise)}) {when}.
        </b>{" "}
        {a.overdue
          ? "Lead Search, adding leads and email are paused until it is paid."
          : "After the due date, Lead Search, adding leads and email pause until it is paid."}
        {more}
        {!isCompanyAdmin && " Please ask your Company Admin to pay it."}
      </p>
      {isCompanyAdmin && pathname !== "/billing" && (
        <Button
          size="sm"
          variant={a.overdue ? "destructive" : "default"}
          render={<Link href="/billing" />}
          nativeButton={false}
        >
          Pay now
        </Button>
      )}
      {!a.overdue && (
        <button
          type="button"
          onClick={() => setHidden(true)}
          className="rounded p-1 hover:bg-amber-100"
          aria-label="Hide for now"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
