"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Panel } from "@/components/common/card-section";
import { CampaignForm, type RecipientsSource } from "@/components/campaigns/campaign-form";

export function NewCampaign() {
  const params = useSearchParams();
  const [recipients, setRecipients] = useState<RecipientsSource>({ kind: "none" });

  useEffect(() => {
    // Reads the selection handed over from the Leads table (sessionStorage is client-only, so after mount).
    if (params.get("from") !== "selection") return;
    try {
      const ids = JSON.parse(sessionStorage.getItem("lx:campaign-leads") ?? "[]") as string[];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing from browser storage after hydration
      if (Array.isArray(ids) && ids.length) setRecipients({ kind: "ids", leadIds: ids });
    } catch {
      // ignore malformed storage
    }
  }, [params]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link href="/campaigns" className="mb-1 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Campaigns
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">New campaign</h1>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel>
          <CampaignForm key={recipients.kind} recipients={recipients} defaultName={params.get("name") ?? ""} />
        </Panel>
        <Panel title="Sending responsibly" icon={<ShieldCheck className="size-4 text-emerald-600" />}>
          <ul className="space-y-2.5 text-sm text-slate-600">
            <li>Messages are sent one at a time (or in small batches) by a background worker, with the interval you choose.</li>
            <li>Each sender has a daily cap. When it&apos;s reached, the campaign waits for the next day instead of exceeding it.</li>
            <li>Every email carries an unsubscribe link and one-click unsubscribe header. Opt-outs are honoured immediately.</li>
            <li>WhatsApp campaigns can only use templates approved by Meta, and reply “STOP” opts a contact out.</li>
            <li>Do-not-contact leads are never messaged, even if selected.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
