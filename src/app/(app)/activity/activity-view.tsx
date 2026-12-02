"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/common/page-header";
import { Pagination } from "@/components/common/pagination";
import { SimpleSelect } from "@/components/common/simple-select";
import { ActivityTimeline } from "@/components/leads/activity-timeline";
import { api, qs } from "@/lib/api-client";
import { ACTIVITY_LABEL, ACTIVITY_TYPES } from "@/lib/constants";
import type { ActivityItem, Paginated } from "@/lib/types";

export function ActivityView() {
  const [type, setType] = useState("");
  const [channel, setChannel] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ["activities", type, channel, page],
    queryFn: () => api.get<Paginated<ActivityItem>>(`/api/activities${qs({ type, channel, page })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 20_000,
  });
  return (
    <div className="space-y-5">
      <PageHeader title="Activity" description="Everything that happened across your leads — sends, deliveries, replies, status changes." />
      <div className="rounded-xl border bg-card shadow-xs">
        <div className="flex flex-wrap gap-2 border-b p-3">
          <SimpleSelect className="w-56" value={type} onChange={(v) => (setType(v), setPage(1))} options={[{ value: "", label: "All activity" }, ...ACTIVITY_TYPES.map((t) => ({ value: t, label: ACTIVITY_LABEL[t] }))]} />
          <SimpleSelect className="w-40" value={channel} onChange={(v) => (setChannel(v), setPage(1))} options={[{ value: "", label: "All channels" }, { value: "EMAIL", label: "Email" }, { value: "WHATSAPP", label: "WhatsApp" }]} />
        </div>
        <div className="p-4 sm:p-6">
          <ActivityTimeline items={data?.items ?? []} loading={isLoading} showLead />
        </div>
        <div className="border-t px-3">
          <Pagination page={page} pageSize={data?.pageSize ?? 30} total={data?.total ?? 0} onPage={setPage} />
        </div>
      </div>
    </div>
  );
}
