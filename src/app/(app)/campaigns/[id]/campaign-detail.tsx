"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict } from "date-fns";
import { AlertTriangle, ArrowLeft, CalendarClock, CheckCircle2, Clock, Eye, Loader2, MessageSquareReply, Pause, Play, RotateCcw, Send, Square, Trash2, Trophy, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { CampaignStatusBadge, ChannelBadge, MessageStatusBadge } from "@/components/common/badges";
import { Panel } from "@/components/common/card-section";
import { Pagination } from "@/components/common/pagination";
import { ProgressRing } from "@/components/common/progress-ring";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api-client";
import { MESSAGE_STATUSES } from "@/lib/constants";
import type { CampaignRow, MessageRow, Paginated } from "@/lib/types";

type Detail = CampaignRow & { createdBy?: { name: string }; template?: { _id: string; name: string; subject?: string } };

export function CampaignDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { has } = useMe();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["campaign", id],
    queryFn: () => api.get<{ campaign: Detail }>(`/api/campaigns/${id}`).then((r) => r.campaign),
    refetchInterval: (q) => (["RUNNING", "SCHEDULED"].includes(q.state.data?.status ?? "") ? 4000 : 20_000),
  });
  const messages = useQuery({
    queryKey: ["campaign-messages", id, status, page],
    queryFn: () => api.get<Paginated<MessageRow>>(`/api/campaigns/${id}/messages${qs({ status, page })}`),
    placeholderData: keepPreviousData,
    refetchInterval: data?.status === "RUNNING" ? 5000 : false,
  });

  const action = useMutation({
    mutationFn: (body: { action: string; messageId?: string }) => api.post<{ retried?: number }>(`/api/campaigns/${id}/actions`, body),
    onSuccess: (r, v) => {
      toast.success(v.action === "retry" ? `${r.retried ?? 0} message(s) re-queued` : `Campaign ${v.action === "stop" ? "stopped" : v.action + "d"}`);
      qc.invalidateQueries({ queryKey: ["campaign", id] });
      qc.invalidateQueries({ queryKey: ["campaign-messages", id] });
      qc.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => api.del(`/api/campaigns/${id}`),
    onSuccess: () => (toast.success("Campaign deleted"), router.replace("/campaigns")),
    onError: (e) => toast.error(e.message),
  });

  if (isLoading || !data) {
    return isLoading ? <Skeleton className="h-96" /> : <p className="py-20 text-center">Campaign not found</p>;
  }
  const s = data.stats;
  const processed = s.total - s.pending;
  const pct = s.total ? (processed / s.total) * 100 : 0;
  const manage = has("campaigns");
  const busy = action.isPending;
  const isEmail = data.channel === "EMAIL";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <Link href="/campaigns" className="mb-1 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Campaigns
          </Link>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight text-slate-900">
            {data.name} <CampaignStatusBadge status={data.status} />
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <ChannelBadge channel={data.channel} />
            <span>{data.emailAccount?.email ?? `${data.whatsappAccount?.name ?? ""} ${data.whatsappAccount?.displayPhone ?? ""}`}</span>
            <span>· Template “{data.template?.name}”</span>
            <span>
              · {data.sendingMode === "BATCH" ? `${data.batchSize} per batch` : "One-by-one"}, every {data.intervalSeconds >= 60 ? `${+(data.intervalSeconds / 60).toFixed(1)} min` : `${data.intervalSeconds}s`}
            </span>
          </p>
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            {data.status === "DRAFT" && (
              <Button size="lg" className="bg-green-600 hover:bg-green-600/90" disabled={busy} onClick={() => action.mutate({ action: "start" })}>
                <Play /> Start
              </Button>
            )}
            {["RUNNING", "SCHEDULED"].includes(data.status) && (
              <Button size="lg" variant="outline" disabled={busy} onClick={() => action.mutate({ action: "pause" })}>
                <Pause /> Pause
              </Button>
            )}
            {data.status === "PAUSED" && (
              <Button size="lg" className="bg-green-600 hover:bg-green-600/90" disabled={busy} onClick={() => action.mutate({ action: "resume" })}>
                <Play /> Resume
              </Button>
            )}
            {s.failed > 0 && data.status !== "STOPPED" && (
              <Button size="lg" variant="outline" disabled={busy} onClick={() => action.mutate({ action: "retry" })}>
                <RotateCcw /> Retry failed ({s.failed})
              </Button>
            )}
            {["RUNNING", "SCHEDULED", "PAUSED", "DRAFT"].includes(data.status) && (
              <Button size="lg" variant="destructive" disabled={busy} onClick={() => confirm("Stop this campaign? Unsent messages will be cancelled.") && action.mutate({ action: "stop" })}>
                <Square /> Stop
              </Button>
            )}
            {["COMPLETED", "STOPPED", "DRAFT"].includes(data.status) && (
              <Button size="icon-lg" variant="ghost" aria-label="Delete campaign" onClick={() => confirm("Delete this campaign? Sent-message history on leads is kept.") && remove.mutate()}>
                <Trash2 />
              </Button>
            )}
          </div>
        )}
      </div>

      {data.lastError && ["RUNNING", "PAUSED"].includes(data.status) && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {data.lastError}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Panel title="Progress">
          <div className="flex items-center gap-5">
            <ProgressRing value={pct} size={104} stroke={10} />
            <ul className="space-y-1.5 text-sm">
              <Legend dot="bg-emerald-500" label="Sent" value={s.sent} />
              <Legend dot="bg-slate-300" label="Pending" value={s.pending} />
              <Legend dot="bg-rose-500" label="Failed" value={s.failed} />
              {s.skipped > 0 && <Legend dot="bg-amber-400" label="Skipped" value={s.skipped} />}
              {s.cancelled > 0 && <Legend dot="bg-slate-200" label="Cancelled" value={s.cancelled} />}
            </ul>
          </div>
          <div className="mt-4 space-y-1.5 border-t pt-3 text-sm text-slate-600">
            {data.status === "SCHEDULED" && data.startAt && (
              <p className="flex items-center gap-2">
                <CalendarClock className="size-4 text-sky-600" /> Starts {format(new Date(data.startAt), "PPp")}
              </p>
            )}
            {data.status === "RUNNING" && data.nextRunAt && (
              <p className="flex items-center gap-2 rounded-md bg-sky-50 px-2 py-1.5 font-medium text-sky-800">
                <Clock className="size-4" /> Next send {new Date(data.nextRunAt) > new Date() ? `in ${formatDistanceToNowStrict(new Date(data.nextRunAt))}` : "now"}
              </p>
            )}
            {data.startedAt && <p>Started {format(new Date(data.startedAt), "PPp")}</p>}
            {data.completedAt && <p>Completed {format(new Date(data.completedAt), "PPp")}</p>}
            {data.createdBy && <p>Created by {data.createdBy.name}</p>}
          </div>
        </Panel>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat icon={Users} label="Total Recipients" value={s.total} tone="text-slate-700 bg-slate-100" />
          <Stat icon={Send} label="Sent" value={s.sent} tone="text-indigo-700 bg-indigo-100" />
          <Stat icon={Clock} label="Pending" value={s.pending} tone="text-slate-600 bg-slate-100" />
          <Stat icon={CheckCircle2} label="Delivered" value={s.delivered} tone="text-emerald-700 bg-emerald-100" hint={isEmail ? "Needs a provider webhook for email" : undefined} />
          <Stat icon={XCircle} label="Failed" value={s.failed} tone="text-rose-700 bg-rose-100" />
          <Stat icon={Eye} label={isEmail ? "Opened" : "Read"} value={isEmail ? s.opened : s.read} tone="text-teal-700 bg-teal-100" hint={isEmail ? "Approximate (image pixels)" : undefined} />
          <Stat icon={MessageSquareReply} label="Replies" value={s.replies} tone="text-sky-700 bg-sky-100" />
          <Stat icon={Trophy} label="Converted" value={s.converted} tone="text-amber-700 bg-amber-100" />
        </div>
      </div>

      <Panel
        title="Recipients"
        bodyClassName="p-0"
        actions={
          <SimpleSelect
            className="h-8 w-40"
            value={status}
            onChange={(v) => (setStatus(v), setPage(1))}
            options={[{ value: "", label: "All statuses" }, ...MESSAGE_STATUSES.map((m) => ({ value: m, label: m.charAt(0) + m.slice(1).toLowerCase() }))]}
          />
        }
      >
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="pl-4">#</TableHead>
                <TableHead>Lead</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Sent</TableHead>
                <TableHead>Engagement</TableHead>
                <TableHead>Error</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {messages.data?.items.map((m, i) => (
                <TableRow key={m._id}>
                  <TableCell className="pl-4 text-muted-foreground tabular-nums">{(page - 1) * (messages.data?.pageSize ?? 25) + i + 1}</TableCell>
                  <TableCell>
                    {m.lead ? (
                      <Link href={`/leads/${m.lead._id}`} className="font-medium hover:text-primary">
                        {m.lead.name}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{m.to ?? "—"}</TableCell>
                  <TableCell>
                    <MessageStatusBadge status={m.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{m.sentAt ? format(new Date(m.sentAt), "PP p") : "—"}</TableCell>
                  <TableCell className="space-x-1 whitespace-nowrap text-xs">
                    {m.deliveredAt && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">Delivered</span>}
                    {(m.openedAt || m.readAt) && <span className="rounded bg-teal-50 px-1.5 py-0.5 text-teal-700">{m.readAt ? "Read" : "Opened"}</span>}
                    {m.repliedAt && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-700">Replied</span>}
                  </TableCell>
                  <TableCell className="max-w-72 truncate text-xs text-rose-700" title={m.error}>
                    {m.error}
                  </TableCell>
                  <TableCell className="text-right">
                    {m.status === "FAILED" && manage && data.status !== "STOPPED" && (
                      <Button size="xs" variant="outline" disabled={busy} onClick={() => action.mutate({ action: "retry", messageId: m._id })}>
                        {busy ? <Loader2 className="animate-spin" /> : <RotateCcw />} Retry
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="border-t px-3">
          <Pagination page={page} pageSize={messages.data?.pageSize ?? 25} total={messages.data?.total ?? 0} onPage={setPage} />
        </div>
      </Panel>
    </div>
  );
}

function Legend({ dot, label, value }: { dot: string; label: string; value: number }) {
  return (
    <li className="flex items-center gap-2">
      <span className={`size-2.5 rounded-full ${dot}`} />
      <span className="w-20 text-slate-600">{label}</span>
      <span className="font-semibold tabular-nums text-slate-900">{value.toLocaleString()}</span>
    </li>
  );
}

function Stat({ icon: Icon, label, value, tone, hint }: { icon: typeof Users; label: string; value: number; tone: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3.5 shadow-xs" title={hint}>
      <div className={`mb-2 inline-flex size-8 items-center justify-center rounded-lg ${tone}`}>
        <Icon className="size-4" />
      </div>
      <div className="text-2xl font-semibold tabular-nums text-slate-900">{value.toLocaleString()}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
