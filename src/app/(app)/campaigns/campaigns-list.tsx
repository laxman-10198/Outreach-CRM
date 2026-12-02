"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Megaphone, Plus } from "lucide-react";
import { CampaignStatusBadge, ChannelBadge } from "@/components/common/badges";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Pagination } from "@/components/common/pagination";
import { SimpleSelect } from "@/components/common/simple-select";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api-client";
import { CAMPAIGN_STATUSES } from "@/lib/constants";
import type { CampaignRow, Paginated } from "@/lib/types";

export function CampaignsList() {
  const { has } = useMe();
  const [status, setStatus] = useState("");
  const [channel, setChannel] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ["campaigns", status, channel, page],
    queryFn: () => api.get<Paginated<CampaignRow>>(`/api/campaigns${qs({ status, channel, page })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Campaigns"
        description="Sequential email and WhatsApp outreach, processed reliably in the background."
        actions={
          has("campaigns") && (
            <Link href="/campaigns/new" className={buttonVariants({ size: "lg" })}>
              <Plus /> New campaign
            </Link>
          )
        }
      />
      <div className="rounded-xl border bg-card shadow-xs">
        <div className="flex flex-wrap gap-2 border-b p-3">
          <SimpleSelect className="w-44" value={status} onChange={(v) => (setStatus(v), setPage(1))} options={[{ value: "", label: "All statuses" }, ...CAMPAIGN_STATUSES.map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }))]} />
          <SimpleSelect className="w-44" value={channel} onChange={(v) => (setChannel(v), setPage(1))} options={[{ value: "", label: "All channels" }, { value: "EMAIL", label: "Email" }, { value: "WHATSAPP", label: "WhatsApp" }]} />
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="pl-4">Campaign</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead className="text-right">Recipients</TableHead>
                <TableHead className="text-right">Sent</TableHead>
                <TableHead className="text-right">Failed</TableHead>
                <TableHead className="text-right">Replies</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-44">Progress</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={8}>
                      <Skeleton className="h-8" />
                    </TableCell>
                  </TableRow>
                ))}
              {data?.items.map((c) => {
                const done = c.stats.total ? Math.round(((c.stats.total - c.stats.pending) / c.stats.total) * 100) : 0;
                return (
                  <TableRow key={c._id}>
                    <TableCell className="pl-4">
                      <Link href={`/campaigns/${c._id}`} className="font-medium text-slate-900 hover:text-primary">
                        {c.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {c.template?.name} · {format(new Date(c.createdAt), "PP")}
                      </div>
                    </TableCell>
                    <TableCell>
                      <ChannelBadge channel={c.channel} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c.totalRecipients.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.stats.sent.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.stats.failed.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.stats.replies.toLocaleString()}</TableCell>
                    <TableCell>
                      <CampaignStatusBadge status={c.status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div className={`h-full rounded-full ${c.status === "COMPLETED" ? "bg-emerald-500" : "bg-primary"}`} style={{ width: `${done}%` }} />
                        </div>
                        <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{done}%</span>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {data && !data.items.length && (
            <EmptyState icon={Megaphone} title="No campaigns yet" description="Select leads in Lead Search or the Leads table, then start a campaign." />
          )}
        </div>
        <div className="border-t px-3">
          <Pagination page={page} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onPage={setPage} />
        </div>
      </div>
    </div>
  );
}
