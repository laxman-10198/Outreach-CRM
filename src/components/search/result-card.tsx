"use client";

import Link from "next/link";
import { BarChart3, Check, ExternalLink, Globe, Loader2, Mail, MapPin, MessageCircle, Phone, UserPlus, X } from "lucide-react";
import { Stars } from "@/components/common/stars";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { PlaceResult } from "@/lib/types";
import { cn } from "@/lib/utils";

function ServiceFlag({ on, label }: { on?: boolean; label: string }) {
  if (on === undefined) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-600">
      {on ? <Check className="size-3.5 text-emerald-600" /> : <X className="size-3.5 text-rose-500" />}
      {label}
    </span>
  );
}

const PRICE: Record<string, string> = { PRICE_LEVEL_INEXPENSIVE: "$", PRICE_LEVEL_MODERATE: "$$", PRICE_LEVEL_EXPENSIVE: "$$$", PRICE_LEVEL_VERY_EXPENSIVE: "$$$$" };

export function ResultCard({
  r,
  selected,
  active,
  adding,
  onToggle,
  onAdd,
  onEmail,
  onWhatsapp,
  onHover,
  onOpen,
}: {
  r: PlaceResult;
  selected: boolean;
  active: boolean;
  adding: boolean;
  onToggle: () => void;
  onAdd: () => void;
  onEmail: () => void;
  onWhatsapp: () => void;
  onHover: (on: boolean) => void;
  /** Double-click: show the full details. */
  onOpen: () => void;
}) {
  const inCrm = Boolean(r.existingLeadId);
  const scoreTone = r.score >= 75 ? "bg-emerald-50 text-emerald-700" : r.score >= 55 ? "bg-lime-50 text-lime-700" : "bg-amber-50 text-amber-700";
  const host = r.website ? r.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : null;

  return (
    <article
      id={`result-${r.placeId}`}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onDoubleClick={(e) => {
        // Double-clicking a button, link or the checkbox does its own thing.
        if ((e.target as HTMLElement).closest("button, a, input, label, [role=checkbox]")) return;
        window.getSelection()?.removeAllRanges();
        onOpen();
      }}
      title="Double-click for full details"
      className={cn("flex h-full cursor-pointer select-none flex-col gap-3 rounded-xl border bg-card p-3 transition-shadow hover:shadow-sm", active && "ring-2 ring-amber-400", selected && "border-primary/40 bg-teal-50/30")}
    >
      <div className="relative h-32 shrink-0 overflow-hidden rounded-lg bg-muted">
        <span className="absolute top-2 left-2 z-10 flex rounded-md bg-white/95 p-1 shadow-sm">
          <Checkbox checked={selected} onCheckedChange={onToggle} aria-label={`Select ${r.name}`} />
        </span>
        <span title="Lead score" className={cn("absolute top-2 right-2 z-10 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold shadow-sm", scoreTone)}>
          <BarChart3 className="size-3.5" /> {r.score}
        </span>
        {r.photoName ? (
          // eslint-disable-next-line @next/next/no-img-element -- redirected Google photo URL, not optimisable
          <img src={`/api/places/photo?name=${encodeURIComponent(r.photoName)}&w=300`} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-2xl font-semibold text-slate-400">{r.name.charAt(0)}</div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-slate-900">{r.name}</h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <Stars rating={r.rating} count={r.reviewCount} />
              {r.priceLevel && PRICE[r.priceLevel] && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{PRICE[r.priceLevel]}</span>}
              {r.category && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">{r.category}</span>}
            </div>
          </div>
          <div className="shrink-0">
            {inCrm ? (
              <Link href={`/leads/${r.existingLeadId}`} className="rounded-md bg-violet-50 px-2 py-1 text-xs font-medium text-violet-700 hover:underline">
                In CRM
              </Link>
            ) : (
              <span className="rounded-md bg-sky-50 px-2 py-1 text-xs font-medium text-sky-700">New</span>
            )}
          </div>
        </div>

        <div className="mt-2 space-y-1 text-[13px] text-slate-600">
          {r.address && (
            <p className="flex items-start gap-1.5">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
              <span className="line-clamp-1">{r.address}</span>
              {r.distanceKm != null && <span className="shrink-0 text-xs text-slate-400">· {r.distanceKm} km</span>}
            </p>
          )}
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {r.phone && (
              <a href={`tel:${r.internationalPhone ?? r.phone}`} className="flex items-center gap-1.5 hover:text-primary">
                <Phone className="size-3.5 text-slate-400" /> {r.internationalPhone ?? r.phone}
              </a>
            )}
            {r.email && (
              <span className="flex items-center gap-1.5">
                <Mail className="size-3.5 text-slate-400" /> {r.email}
              </span>
            )}
            {host && (
              <a href={r.website} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1.5 hover:text-primary">
                <Globe className="size-3.5 shrink-0 text-slate-400" /> <span className="truncate">{host}</span>
              </a>
            )}
            {r.googleMapsUrl && (
              <a href={r.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-primary hover:underline">
                Google Maps <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>

        <div className="mt-auto flex flex-col gap-2.5 pt-2.5">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <ServiceFlag on={r.serviceOptions?.dineIn} label="Dine-in" />
            <ServiceFlag on={r.serviceOptions?.takeout} label="Takeaway" />
            <ServiceFlag on={r.serviceOptions?.delivery} label="Delivery" />
            <ServiceFlag on={r.serviceOptions?.curbsidePickup} label="Curbside" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={onAdd} disabled={adding || inCrm} className="bg-[#0f4c5c] hover:bg-[#0f4c5c]/90">
              {adding ? <Loader2 className="animate-spin" /> : <UserPlus />} {inCrm ? "Added" : "Add Lead"}
            </Button>
            <ActionButton disabled={!inCrm} reason="Add this lead to the CRM first" onClick={onEmail} icon={<Mail />} label="Email" className="border-sky-200 text-sky-700 hover:bg-sky-50" />
            <ActionButton disabled={!inCrm || !r.phone} reason={!inCrm ? "Add this lead to the CRM first" : "No phone number"} onClick={onWhatsapp} icon={<MessageCircle />} label="WhatsApp" className="border-green-200 text-green-700 hover:bg-green-50" />
          </div>
        </div>
      </div>
    </article>
  );
}

function ActionButton({ disabled, reason, onClick, icon, label, className }: { disabled: boolean; reason: string; onClick: () => void; icon: React.ReactNode; label: string; className: string }) {
  const btn = (
    <Button size="sm" variant="outline" onClick={onClick} disabled={disabled} className={className}>
      {icon} {label}
    </Button>
  );
  if (!disabled) return btn;
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} />}>{btn}</TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}
