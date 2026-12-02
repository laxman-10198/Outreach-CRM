"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Panel } from "@/components/common/card-section";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { DailyLine, DailyStackedBars, HBars } from "@/components/charts/charts";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api-client";
import { LEAD_STATUSES, LEAD_STATUS_META } from "@/lib/constants";

type ChannelStats = { sent: number; delivered: number; opened: number; replied: number; failed: number };
type Analytics = {
  series: { date: string; leads: number; email: number; whatsapp: number }[];
  byChannel: Partial<Record<"EMAIL" | "WHATSAPP", ChannelStats>>;
  byStatus: Record<string, number>;
  bySource: Record<string, number>;
  topCities: { city: string; leads: number }[];
  funnel: { total: number; contacted: number; interested: number; converted: number };
};

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");

/** `embedded`: shown under the dashboard, so it uses a section heading instead of a page title. */
export function AnalyticsView({ embedded = false }: { embedded?: boolean }) {
  const [days, setDays] = useState("30");
  const { data, isLoading } = useQuery({ queryKey: ["analytics", days], queryFn: () => api.get<Analytics>(`/api/analytics?days=${days}`) });
  const [showTable, setShowTable] = useState(false);

  return (
    <div className="space-y-5">
      <AnalyticsHeader
        embedded={embedded}
        actions={
          <SimpleSelect
            className="w-40"
            value={days}
            onChange={setDays}
            options={[
              { value: "7", label: "Last 7 days" },
              { value: "30", label: "Last 30 days" },
              { value: "90", label: "Last 90 days" },
              { value: "365", label: "Last 12 months" },
            ]}
          />
        }
      />
      {isLoading || !data ? (
        <div className="grid gap-5 lg:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-72" />)}</div>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="New leads per day">
              <DailyLine data={data.series} dataKey="leads" name="New leads" />
            </Panel>
            <Panel title="Messages sent per day" actions={<button className="text-xs text-primary hover:underline" onClick={() => setShowTable((s) => !s)}>{showTable ? "Show chart" : "Show table"}</button>}>
              {showTable ? (
                <div className="max-h-64 overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Date</TableHead><TableHead className="text-right">Email</TableHead><TableHead className="text-right">WhatsApp</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.series.filter((d) => d.email || d.whatsapp).map((d) => (
                        <TableRow key={d.date}><TableCell>{d.date}</TableCell><TableCell className="text-right tabular-nums">{d.email}</TableCell><TableCell className="text-right tabular-nums">{d.whatsapp}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <DailyStackedBars data={data.series} />
              )}
            </Panel>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <Panel title="Conversion funnel">
              <HBars
                rows={[
                  { label: "New leads", value: data.funnel.total },
                  { label: "Contacted", value: data.funnel.contacted },
                  { label: "Interested+", value: data.funnel.interested },
                  { label: "Converted", value: data.funnel.converted },
                ]}
              />
              <p className="mt-3 text-xs text-muted-foreground">Lead → converted: <span className="font-semibold text-slate-800">{pct(data.funnel.converted, data.funnel.total)}</span></p>
            </Panel>
            <Panel title="Leads by status">
              <HBars rows={LEAD_STATUSES.map((s) => ({ label: LEAD_STATUS_META[s].label, value: data.byStatus[s] ?? 0 }))} />
            </Panel>
            <Panel title="Top cities">
              {data.topCities.length ? <HBars rows={data.topCities.map((c) => ({ label: c.city, value: c.leads }))} /> : <p className="text-sm text-muted-foreground">No data yet.</p>}
            </Panel>
          </div>

          <Panel title="Channel performance" bodyClassName="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="pl-4">Channel</TableHead>
                  <TableHead className="text-right">Sent</TableHead>
                  <TableHead className="text-right">Delivered</TableHead>
                  <TableHead className="text-right">Opened / read</TableHead>
                  <TableHead className="text-right">Replied</TableHead>
                  <TableHead className="text-right">Failed</TableHead>
                  <TableHead className="text-right">Reply rate</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(["EMAIL", "WHATSAPP"] as const).map((c) => {
                  const s = data.byChannel[c] ?? { sent: 0, delivered: 0, opened: 0, replied: 0, failed: 0 };
                  return (
                    <TableRow key={c}>
                      <TableCell className="pl-4 font-medium">{c === "EMAIL" ? "Email" : "WhatsApp"}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.sent.toLocaleString()}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.delivered.toLocaleString()} <span className="text-xs text-muted-foreground">{pct(s.delivered, s.sent)}</span></TableCell>
                      <TableCell className="text-right tabular-nums">{s.opened.toLocaleString()} <span className="text-xs text-muted-foreground">{pct(s.opened, s.sent)}</span></TableCell>
                      <TableCell className="text-right tabular-nums">{s.replied.toLocaleString()}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.failed.toLocaleString()}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{pct(s.replied, s.sent)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">Email delivery needs a provider webhook; email opens are approximate because many clients block tracking images.</p>
          </Panel>
        </>
      )}
    </div>
  );
}

function AnalyticsHeader({ embedded, actions }: { embedded: boolean; actions: React.ReactNode }) {
  if (!embedded) return <PageHeader title="Analytics" description="Lead growth, outreach volume and conversion." actions={actions} />;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Analytics</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Lead growth, outreach volume and conversion.</p>
      </div>
      {actions}
    </div>
  );
}
