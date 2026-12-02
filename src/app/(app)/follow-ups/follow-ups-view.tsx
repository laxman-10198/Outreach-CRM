"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, isPast } from "date-fns";
import { CalendarCheck, Check, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { LeadStatusBadge } from "@/components/common/badges";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Pagination } from "@/components/common/pagination";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, qs } from "@/lib/api-client";
import type { LeadStatus } from "@/lib/constants";
import type { Paginated } from "@/lib/types";

type Row = { _id: string; title: string; notes?: string; dueAt: string; status: string; completedAt?: string; lead?: { _id: string; name: string; status: LeadStatus; phone?: string; email?: string }; assignee?: { name: string } };

const RANGES = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Next 7 days" },
  { value: "all", label: "All upcoming" },
  { value: "done", label: "Completed" },
] as const;

export function FollowUpsView() {
  const qc = useQueryClient();
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("today");
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ["follow-ups", range, mine, page],
    queryFn: () => api.get<Paginated<Row>>(`/api/follow-ups${qs(range === "done" ? { status: "DONE", mine, page } : { range, mine, page })}`),
    placeholderData: keepPreviousData,
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/api/follow-ups/${id}`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["follow-ups"] });
      qc.invalidateQueries({ queryKey: ["nav-counts"] });
      qc.invalidateQueries({ queryKey: ["followups-due-bell"] });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="Follow-ups" description="Calls, emails and meetings you've planned with leads." />
      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map((r) => (
          <button key={r.value} onClick={() => (setRange(r.value), setPage(1))} className={`rounded-full border px-3 py-1 text-sm ${range === r.value ? "border-primary bg-primary text-white" : "bg-card hover:bg-muted"}`}>
            {r.label}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="accent-[var(--primary)]" /> Assigned to me
        </label>
      </div>
      <div className="rounded-xl border bg-card shadow-xs">
        {isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : !data?.items.length ? (
          <EmptyState icon={CalendarCheck} title="Nothing here" description="Schedule follow-ups from a lead's page." />
        ) : (
          <ul className="divide-y">
            {data.items.map((f) => {
              const overdue = f.status === "PENDING" && isPast(new Date(f.dueAt));
              return (
                <li key={f._id} className="flex flex-wrap items-center gap-4 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{f.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {f.lead && (
                        <Link href={`/leads/${f.lead._id}`} className="font-medium text-primary hover:underline">
                          {f.lead.name}
                        </Link>
                      )}
                      {f.assignee && ` · ${f.assignee.name}`}
                    </p>
                    {f.notes && <p className="mt-0.5 text-sm text-slate-600">{f.notes}</p>}
                  </div>
                  {f.lead && <LeadStatusBadge status={f.lead.status} />}
                  <div className={`w-44 text-right text-sm ${overdue ? "font-medium text-rose-600" : "text-slate-600"}`}>
                    <div>{format(new Date(f.dueAt), "PP p")}</div>
                    <div className="text-xs">{f.status === "DONE" && f.completedAt ? `Done ${formatDistanceToNow(new Date(f.completedAt), { addSuffix: true })}` : formatDistanceToNow(new Date(f.dueAt), { addSuffix: true })}</div>
                  </div>
                  {f.status === "PENDING" && (
                    <div className="flex gap-1">
                      {f.lead?.phone && (
                        <a href={`tel:${f.lead.phone}`} className="inline-flex size-8 items-center justify-center rounded-lg border hover:bg-muted" aria-label="Call">
                          <Phone className="size-4" />
                        </a>
                      )}
                      <Button size="sm" onClick={() => update.mutate({ id: f._id, status: "DONE" })}>
                        <Check /> Done
                      </Button>
                      <Button size="icon-sm" variant="ghost" aria-label="Cancel" onClick={() => update.mutate({ id: f._id, status: "CANCELLED" })}>
                        <X />
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-t px-3">
          <Pagination page={page} pageSize={data?.pageSize ?? 25} total={data?.total ?? 0} onPage={setPage} />
        </div>
      </div>
    </div>
  );
}
