"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Inbox } from "lucide-react";
import { MessageStatusBadge } from "@/components/common/badges";
import { EmptyState } from "@/components/common/empty-state";
import { Pagination } from "@/components/common/pagination";
import { SimpleSelect } from "@/components/common/simple-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, qs } from "@/lib/api-client";
import { MESSAGE_STATUSES } from "@/lib/constants";
import type { MessageRow, Paginated } from "@/lib/types";

export function MessagesTable({ channel }: { channel: "EMAIL" | "WHATSAPP" }) {
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [replied, setReplied] = useState(false);
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ["messages", channel, status, kind, replied, page],
    queryFn: () => api.get<Paginated<MessageRow>>(`/api/messages${qs({ channel, status, kind, replied: replied || undefined, page })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
  return (
    <div className="rounded-xl border bg-card shadow-xs">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <SimpleSelect className="w-40" placeholder="All statuses" value={status} onChange={(v) => (setStatus(v), setPage(1))} options={[{ value: "", label: "All statuses" }, ...MESSAGE_STATUSES.map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }))]} />
        <SimpleSelect className="w-40" placeholder="All messages" value={kind} onChange={(v) => (setKind(v), setPage(1))} options={[{ value: "", label: "All messages" }, { value: "DIRECT", label: "One-to-one" }, { value: "CAMPAIGN", label: "Campaign" }]} />
        <label className="ml-1 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={replied} onChange={(e) => (setReplied(e.target.checked), setPage(1))} className="accent-[var(--primary)]" /> Replied only
        </label>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="pl-4">Lead</TableHead>
              <TableHead>{channel === "EMAIL" ? "Subject" : "To"}</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Sent / scheduled</TableHead>
              <TableHead>Engagement</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading &&
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={7}>
                    <Skeleton className="h-7" />
                  </TableCell>
                </TableRow>
              ))}
            {data?.items.map((m) => (
              <TableRow key={m._id}>
                <TableCell className="pl-4">{m.lead ? <Link href={`/leads/${m.lead._id}`} className="font-medium hover:text-primary">{m.lead.name}</Link> : "—"}</TableCell>
                <TableCell className="max-w-72">
                  <div className="truncate">{channel === "EMAIL" ? (m.subject ?? "—") : (m.to ?? "—")}</div>
                  {channel === "EMAIL" && m.to && <div className="truncate text-xs text-muted-foreground">{m.to}</div>}
                  {m.error && <div className="line-clamp-2 whitespace-normal text-xs text-rose-700" title={m.error}>{m.error}</div>}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{m.campaign ? <Link href={`/campaigns/${m.campaign._id}`} className="hover:text-primary">{m.campaign.name}</Link> : "One-to-one"}</TableCell>
                <TableCell><MessageStatusBadge status={m.status} /></TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{format(new Date(m.createdAt), "PP p")}</TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                  {m.sentAt ? format(new Date(m.sentAt), "PP p") : m.scheduledAt ? `Scheduled ${format(new Date(m.scheduledAt), "PP p")}` : "—"}
                </TableCell>
                <TableCell className="space-x-1 whitespace-nowrap text-xs">
                  {m.deliveredAt && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">Delivered</span>}
                  {(m.openedAt || m.readAt) && <span className="rounded bg-teal-50 px-1.5 py-0.5 text-teal-700">{m.readAt ? "Read" : "Opened"}</span>}
                  {m.repliedAt && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-700">Replied</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data && !data.items.length && <EmptyState icon={Inbox} title="No messages yet" description="Messages you send one-to-one or through campaigns appear here." />}
      </div>
      <div className="border-t px-3">
        <Pagination page={page} pageSize={data?.pageSize ?? 25} total={data?.total ?? 0} onPage={setPage} />
      </div>
    </div>
  );
}
