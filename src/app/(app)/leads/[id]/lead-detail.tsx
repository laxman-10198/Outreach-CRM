"use client";

import { isPhoneOk, PhoneInput } from "@/components/common/phone-input";
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  Ban,
  CalendarClock,
  CalendarPlus,
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { LeadStatusBadge } from "@/components/common/badges";
import { Panel } from "@/components/common/card-section";
import { Field } from "@/components/common/field";
import { SimpleSelect } from "@/components/common/simple-select";
import { Stars } from "@/components/common/stars";
import { ActivityTimeline } from "@/components/leads/activity-timeline";
import { ComposeEmailDialog } from "@/components/leads/compose-email-dialog";
import { ComposeWhatsappDialog } from "@/components/leads/compose-whatsapp-dialog";
import { AssignLeadsDialog } from "@/components/leads/assign-leads-dialog";
import { LeadThumb } from "@/components/leads/lead-dialogs";
import { PlaceDetailsDialog, type PlaceBasics } from "@/components/search/place-details-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api-client";
import { LEAD_STATUSES, LEAD_STATUS_META, type LeadStatus } from "@/lib/constants";
import type { ActivityItem } from "@/lib/types";

type LeadDetail = {
  lead: { _id: string; name: string; status: LeadStatus; score: number; category?: string; city?: string; country?: string; phone?: string; email?: string; website?: string; rating?: number; reviewCount?: number; photoName?: string; notes?: string; tags?: string[]; source: string; createdAt: string; lastContactedAt?: string; owner?: { _id: string; name: string } | null };
  business: { address?: string; googleMapsUrl?: string; googlePlaceId?: string; emailSource?: string; photoName?: string; priceLevel?: string } | null;
  contacts: { _id: string; name?: string; email?: string; phone?: string; isPrimary: boolean; emailOptOut: boolean; whatsappOptOut: boolean; lastInboundWhatsAppAt?: string; whatsappOptInAt?: string; whatsappOptInSource?: string }[];
  followUps: { _id: string; title: string; notes?: string; dueAt: string; status: "PENDING" | "DONE" | "CANCELLED"; assignee?: { name: string } }[];
  messageCounts: Record<string, number>;
  whatsappChats: { id: string; unread: number; lastMessageAt: string | null; number: string | null }[];
};

export function LeadDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { has, isAdmin } = useMe();
  const [compose, setCompose] = useState<"email" | "whatsapp" | null>(null);
  const [showPlace, setShowPlace] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [followOpen, setFollowOpen] = useState(false);
  const [note, setNote] = useState("");
  const [assignOpen, setAssignOpen] = useState(false);
  const [consentSource, setConsentSource] = useState("VERBAL");

  const detail = useQuery({ queryKey: ["lead", id], queryFn: () => api.get<LeadDetail>(`/api/leads/${id}`) });
  const activity = useInfiniteQuery({
    queryKey: ["lead-activity", id],
    queryFn: ({ pageParam }) => api.get<{ items: ActivityItem[]; hasMore: boolean }>(`/api/leads/${id}/activities${pageParam ? `?before=${pageParam}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (last) => (last.hasMore ? last.items.at(-1)?.createdAt : undefined),
    refetchInterval: 20_000,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["lead", id] });
    qc.invalidateQueries({ queryKey: ["lead-activity", id] });
    qc.invalidateQueries({ queryKey: ["leads"] });
  };

  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/api/leads/${id}`, body),
    onSuccess: () => (refresh(), toast.success("Lead updated")),
    onError: (e) => toast.error(e.message),
  });
  const addNote = useMutation({
    mutationFn: () => api.post(`/api/leads/${id}/notes`, { text: note }),
    onSuccess: () => (setNote(""), refresh()),
    onError: (e) => toast.error(e.message),
  });
  const completeFollowUp = useMutation({
    mutationFn: (fid: string) => api.patch(`/api/follow-ups/${fid}`, { status: "DONE" }),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => api.del(`/api/leads/${id}`),
    onSuccess: () => {
      toast.success("Lead deleted");
      qc.invalidateQueries({ queryKey: ["leads"] });
      router.replace("/leads");
    },
    onError: (e) => toast.error(e.message),
  });

  if (detail.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <div className="py-20 text-center">
        <p className="font-medium">Lead not found</p>
        <Link href="/leads" className="text-sm text-primary hover:underline">
          Back to leads
        </Link>
      </div>
    );
  }

  const { lead, business, contacts, followUps, messageCounts, whatsappChats } = detail.data;
  const placeBasics: PlaceBasics = {
    placeId: business?.googlePlaceId,
    name: lead.name,
    category: lead.category,
    address: business?.address,
    phone: lead.phone,
    email: lead.email,
    website: lead.website,
    rating: lead.rating,
    reviewCount: lead.reviewCount,
    priceLevel: business?.priceLevel,
    googleMapsUrl: business?.googleMapsUrl,
    photoName: business?.photoName ?? lead.photoName,
  };
  const primary = contacts.find((c) => c.isPrimary);
  const dnc = lead.status === "DO_NOT_CONTACT";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <Link href="/leads" className="mb-1 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Leads
          </Link>
          <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setShowPlace(true)}
            title="View photos and full details"
            className="shrink-0 rounded-xl ring-offset-2 transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <LeadThumb name={lead.name} photoName={business?.photoName ?? lead.photoName} className="size-20 rounded-xl text-2xl" />
          </button>
          <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{lead.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <LeadStatusBadge status={lead.status} />
            {lead.category && <span>{lead.category}</span>}
            {lead.city && <span>· {[lead.city, lead.country].filter(Boolean).join(", ")}</span>}
            <span>· Score {lead.score}</span>
            <span>· Added {formatDistanceToNow(new Date(lead.createdAt), { addSuffix: true })}</span>
            {lead.owner && <span className="text-violet-700">· Assigned to {lead.owner.name}</span>}
            {isAdmin && (
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => setAssignOpen(true)}>
                {lead.owner ? "Reassign" : "Assign"}
              </button>
            )}
          </div>
          <button type="button" onClick={() => setShowPlace(true)} className="mt-1 text-sm font-medium text-primary hover:underline">
            View full details
          </button>
          </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {has("leads") && (
            <SimpleSelect
              className="h-9 w-44"
              aria-label="Lead status"
              value={lead.status}
              onChange={(v) => v && v !== lead.status && update.mutate({ status: v })}
              options={LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_META[s].label }))}
            />
          )}
          {has("email") && (
            <Button variant="outline" size="lg" className="border-sky-200 text-sky-700" disabled={dnc || !lead.email || primary?.emailOptOut} onClick={() => setCompose("email")}>
              <Mail /> Email
            </Button>
          )}
          {has("whatsapp") && (
            <Button variant="outline" size="lg" className="border-green-200 text-green-700" disabled={dnc || !lead.phone || primary?.whatsappOptOut} onClick={() => setCompose("whatsapp")}>
              <MessageCircle /> WhatsApp
            </Button>
          )}
          {has("follow_ups") && (
            <Button variant="outline" size="lg" onClick={() => setFollowOpen(true)}>
              <CalendarPlus /> Follow-up
            </Button>
          )}
          {has("leads") && (
            <Button variant="destructive" size="icon-lg" aria-label="Delete lead" onClick={() => confirm("Delete this lead and its history?") && remove.mutate()}>
              <Trash2 />
            </Button>
          )}
        </div>
      </div>

      {dnc && (
        <div className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <Ban className="size-4" /> Marked do-not-contact — no emails or WhatsApp messages will be sent to this lead, including from campaigns.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-5">
          <Panel
            title="Business details"
            actions={
              has("leads") && (
                <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
                  <Pencil /> Edit
                </Button>
              )
            }
          >
            <dl className="grid gap-3 text-sm">
              <Row icon={<Phone />} label="Phone">
                {lead.phone ? <a href={`tel:${lead.phone}`} className="hover:text-primary">{lead.phone}</a> : "—"}
                {primary?.whatsappOptOut && <OptOut label="WhatsApp opt-out" />}
              </Row>
              <Row icon={<Mail />} label="Email">
                {lead.email ? <a href={`mailto:${lead.email}`} className="hover:text-primary">{lead.email}</a> : "—"}
                {business?.emailSource === "website" && <span className="ml-2 text-xs text-muted-foreground">(found on website)</span>}
                {primary?.emailOptOut && <OptOut label="Unsubscribed" />}
              </Row>
              <Row icon={<Globe />} label="Website">
                {lead.website ? (
                  <a href={lead.website} target="_blank" rel="noopener noreferrer" className="break-all hover:text-primary">
                    {lead.website.replace(/^https?:\/\//, "")}
                  </a>
                ) : (
                  "—"
                )}
              </Row>
              <Row icon={<MapPin />} label="Address">
                {business?.address ?? "—"}
              </Row>
              <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                <Stars rating={lead.rating} count={lead.reviewCount} />
                {business?.googleMapsUrl && (
                  <a href={business.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                    View on Google Maps <ExternalLink className="size-3.5" />
                  </a>
                )}
              </div>
              {business?.googlePlaceId && <p className="text-xs break-all text-muted-foreground">Place ID: {business.googlePlaceId}</p>}
            </dl>
          </Panel>

          <Panel title="Outreach">
            <div className="grid grid-cols-3 gap-3 text-center">
              <MiniStat label="Emails" value={messageCounts.EMAIL ?? 0} />
              <MiniStat label="WhatsApp" value={messageCounts.WHATSAPP ?? 0} />
              <MiniStat label="Last contact" value={lead.lastContactedAt ? formatDistanceToNow(new Date(lead.lastContactedAt), { addSuffix: true }) : "Never"} small />
            </div>
            {has("whatsapp") && (
              <div className="mt-4 space-y-2 border-t pt-3 text-sm">
                {whatsappChats.map((c) => (
                  <Link key={c.id} href={`/whatsapp-inbox?c=${c.id}`} className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-green-800 hover:bg-green-100">
                    <MessageCircle className="size-4" />
                    <span className="flex-1">WhatsApp chat{c.number ? ` on ${c.number}` : ""}</span>
                    {c.unread > 0 && <span className="rounded-full bg-green-600 px-1.5 text-xs text-white">{c.unread}</span>}
                    <span className="text-xs">Open →</span>
                  </Link>
                ))}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-700">WhatsApp consent:</span>
                  {primary?.whatsappOptOut ? (
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-700">Opted out</span>
                  ) : primary?.whatsappOptInAt ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                      Opted in {format(new Date(primary.whatsappOptInAt), "PP")} · {(primary.whatsappOptInSource ?? "other").replace(/_/g, " ").toLowerCase()}
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Not recorded</span>
                  )}
                </div>
                {has("leads") && primary && (
                  <div className="flex flex-wrap items-center gap-2">
                    {!primary.whatsappOptInAt || primary.whatsappOptOut ? (
                      <>
                        <SimpleSelect
                          className="h-8 w-40"
                          aria-label="Consent source"
                          value={consentSource}
                          onChange={(v) => setConsentSource(v || "VERBAL")}
                          options={[
                            { value: "VERBAL", label: "Verbal / call" },
                            { value: "WEBSITE_FORM", label: "Website form" },
                            { value: "IMPORT", label: "Imported list" },
                            { value: "OTHER", label: "Other" },
                          ]}
                        />
                        <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ whatsappConsent: { status: "OPTED_IN", source: consentSource } })}>
                          Record opt-in
                        </Button>
                      </>
                    ) : null}
                    {!primary.whatsappOptOut && (
                      <Button size="sm" variant="ghost" className="text-rose-700" disabled={update.isPending} onClick={() => confirm("Record that this contact opted out of WhatsApp? No more WhatsApp messages will be sent to them.") && update.mutate({ whatsappConsent: { status: "OPTED_OUT" } })}>
                        Record opt-out
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </Panel>

          <Panel title="Follow-ups" icon={<CalendarClock className="size-4 text-muted-foreground" />}>
            {followUps.length === 0 ? (
              <p className="text-sm text-muted-foreground">No follow-ups scheduled.</p>
            ) : (
              <ul className="divide-y">
                {followUps.map((f) => {
                  const overdue = f.status === "PENDING" && new Date(f.dueAt) < new Date();
                  return (
                    <li key={f._id} className="flex items-start justify-between gap-3 py-2.5">
                      <div>
                        <p className={`text-sm font-medium ${f.status === "DONE" ? "text-muted-foreground line-through" : "text-slate-800"}`}>{f.title}</p>
                        <p className={`text-xs ${overdue ? "font-medium text-rose-600" : "text-muted-foreground"}`}>
                          {format(new Date(f.dueAt), "PPp")} {overdue && "· overdue"}
                        </p>
                        {f.notes && <p className="mt-1 text-xs text-slate-600">{f.notes}</p>}
                      </div>
                      {f.status === "PENDING" && has("follow_ups") && (
                        <Button size="sm" variant="outline" onClick={() => completeFollowUp.mutate(f._id)}>
                          <Check /> Done
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title="Activity timeline" bodyClassName="p-0">
          {has("leads") && (
            <div className="border-b p-4">
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note — call summary, next steps…" />
              <div className="mt-2 flex justify-end">
                <Button size="sm" disabled={!note.trim() || addNote.isPending} onClick={() => addNote.mutate()}>
                  {addNote.isPending && <Loader2 className="animate-spin" />} Add note
                </Button>
              </div>
            </div>
          )}
          <div className="p-4">
            <ActivityTimeline items={activity.data?.pages.flatMap((p) => p.items) ?? []} loading={activity.isLoading} />
            {activity.hasNextPage && (
              <Button variant="ghost" className="mt-2 w-full" onClick={() => activity.fetchNextPage()} disabled={activity.isFetchingNextPage}>
                {activity.isFetchingNextPage && <Loader2 className="animate-spin" />} Load older activity
              </Button>
            )}
          </div>
        </Panel>
      </div>

      <PlaceDetailsDialog place={showPlace ? placeBasics : null} onClose={() => setShowPlace(false)} />
      <ComposeEmailDialog open={compose === "email"} onOpenChange={(o) => !o && setCompose(null)} lead={{ _id: lead._id, name: lead.name, email: lead.email, category: lead.category }} />
      <ComposeWhatsappDialog open={compose === "whatsapp"} onOpenChange={(o) => !o && setCompose(null)} lead={{ _id: lead._id, name: lead.name, phone: lead.phone }} />
      <EditContactDialog open={editOpen} onOpenChange={setEditOpen} lead={lead} onSave={(b) => update.mutateAsync(b).then(() => setEditOpen(false))} />
      {isAdmin && <AssignLeadsDialog open={assignOpen} onOpenChange={setAssignOpen} leadIds={[lead._id]} onDone={refresh} />}
      <FollowUpDialog open={followOpen} onOpenChange={setFollowOpen} leadId={lead._id} onDone={refresh} />
    </div>
  );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[1.25rem_5.5rem_1fr] items-start gap-2">
      <span className="mt-0.5 text-slate-400 [&_svg]:size-4">{icon}</span>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-slate-800">{children}</dd>
    </div>
  );
}
const OptOut = ({ label }: { label: string }) => <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-700">{label}</span>;
function MiniStat({ label, value, small }: { label: string; value: number | string; small?: boolean }) {
  return (
    <div className="rounded-lg bg-muted/60 px-2 py-3">
      <div className={small ? "text-sm font-medium text-slate-800" : "text-xl font-semibold tabular-nums text-slate-900"}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

type ContactFields = { phone?: string; email?: string; website?: string };

function EditContactDialog({ open, onOpenChange, lead, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; lead: ContactFields; onSave: (b: Record<string, string>) => Promise<unknown> }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted only while open, so the form starts from the current values each time. */}
        {open && <EditContactBody lead={lead} onSave={onSave} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function EditContactBody({ lead, onSave, onCancel }: { lead: ContactFields; onSave: (b: Record<string, string>) => Promise<unknown>; onCancel: () => void }) {
  const [v, setV] = useState({ phone: lead.phone ?? "", email: lead.email ?? "", website: lead.website ?? "" });
  const [saving, setSaving] = useState(false);
  return (
    <>
        <DialogHeader>
          <DialogTitle>Edit contact details</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Phone">
            <PhoneInput value={v.phone} onChange={(phone) => setV((s) => ({ ...s, phone }))} />
          </Field>
          <Field label="Email">
            <Input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
          </Field>
          <Field label="Website">
            <Input value={v.website} onChange={(e) => setV({ ...v, website: e.target.value })} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            disabled={saving || (v.phone !== (lead.phone ?? "") && !isPhoneOk(v.phone))}
            onClick={async () => {
              setSaving(true);
              await onSave(v).catch(() => {});
              setSaving(false);
            }}
          >
            {saving && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
    </>
  );
}

export function FollowUpDialog({ open, onOpenChange, leadId, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; leadId: string; onDone: () => void }) {
  const [title, setTitle] = useState("Call back");
  const [dueAt, setDueAt] = useState("");
  const [notes, setNotes] = useState("");
  const create = useMutation({
    mutationFn: () => api.post("/api/follow-ups", { leadId, title, notes, dueAt: new Date(dueAt).toISOString() }),
    onSuccess: () => {
      toast.success("Follow-up scheduled");
      onDone();
      onOpenChange(false);
      setNotes("");
      setDueAt("");
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Schedule follow-up</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Title" required>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Due" required>
            <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          </Field>
          <Field label="Notes">
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!title.trim() || !dueAt || create.isPending} onClick={() => create.mutate()}>
            {create.isPending && <Loader2 className="animate-spin" />} Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
