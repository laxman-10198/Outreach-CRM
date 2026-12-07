"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Clock, ExternalLink, Globe, Loader2, Mail, MapPin, Phone, Star, X } from "lucide-react";
import { Stars } from "@/components/common/stars";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, qs } from "@/lib/api-client";
import type { PlaceDetails, PlaceResult } from "@/lib/types";
import { cn } from "@/lib/utils";

/** What we already know about the place (a search result, or a lead and its business). */
export type PlaceBasics = Pick<PlaceResult, "name"> &
  Partial<
    Pick<
      PlaceResult,
      "category" | "address" | "phone" | "internationalPhone" | "email" | "website" | "rating" | "reviewCount" | "priceLevel" | "googleMapsUrl" | "photoName" | "distanceKm" | "serviceOptions" | "businessStatus"
    >
  > & { placeId?: string | null };

const PRICE: Record<string, string> = { PRICE_LEVEL_INEXPENSIVE: "$", PRICE_LEVEL_MODERATE: "$$", PRICE_LEVEL_EXPENSIVE: "$$$", PRICE_LEVEL_VERY_EXPENSIVE: "$$$$" };
const photoSrc = (name: string, w: number) => `/api/places/photo?name=${encodeURIComponent(name)}&w=${w}`;

/** Full details of a business: photos, contact details, opening hours, Google's summary and recent reviews. */
export function PlaceDetailsDialog({ place, onClose, footer }: { place: PlaceBasics | null; onClose: () => void; footer?: React.ReactNode }) {
  return (
    <Dialog open={Boolean(place)} onOpenChange={(o) => !o && onClose()}>
      {place && (
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {/* Keyed so the photo picker resets for each place. */}
          <Body key={place.placeId ?? place.name} place={place} />
          {footer && <DialogFooter>{footer}</DialogFooter>}
        </DialogContent>
      )}
    </Dialog>
  );
}

function Body({ place }: { place: PlaceBasics }) {
  const details = useQuery({
    queryKey: ["place-details", place.placeId],
    queryFn: () => api.get<PlaceDetails>(`/api/places/details${qs({ placeId: place.placeId! })}`),
    enabled: Boolean(place.placeId),
    staleTime: 60 * 60_000,
    retry: false,
  });
  const d = details.data;
  const photos = d?.photos.length ? d.photos : place.photoName ? [{ name: place.photoName, author: undefined }] : [];
  const [shown, setShown] = useState(0);
  const current = photos[Math.min(shown, photos.length - 1)];
  const phone = place.internationalPhone ?? place.phone;
  const host = place.website?.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const closed = (d?.businessStatus ?? place.businessStatus)?.startsWith("CLOSED");

  return (
    <div className="space-y-4">
      {/* Photos */}
      <div className="space-y-2">
        <div className="relative h-56 overflow-hidden rounded-lg bg-muted sm:h-72">
          {current ? (
            // eslint-disable-next-line @next/next/no-img-element -- redirected Google photo URL, not optimisable
            <img src={photoSrc(current.name, 1000)} alt={place.name} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center text-5xl font-semibold text-slate-400">{place.name.charAt(0)}</div>
          )}
          {current?.author && <span className="absolute right-2 bottom-2 rounded bg-black/50 px-1.5 py-0.5 text-[11px] text-white">Photo: {current.author}</span>}
        </div>
        {photos.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {photos.map((p, i) => (
              <button
                key={p.name}
                type="button"
                onClick={() => setShown(i)}
                aria-label={`Photo ${i + 1}`}
                className={cn("size-16 shrink-0 overflow-hidden rounded-md border-2", i === shown ? "border-primary" : "border-transparent opacity-80 hover:opacity-100")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- redirected Google photo URL */}
                <img src={photoSrc(p.name, 160)} alt="" loading="lazy" className="size-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      <DialogHeader>
        <DialogTitle className="text-xl">{place.name}</DialogTitle>
        <DialogDescription className="sr-only">Business details from Google</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          <Stars rating={place.rating} count={place.reviewCount} />
          {place.priceLevel && PRICE[place.priceLevel] && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{PRICE[place.priceLevel]}</span>}
          {place.category && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">{place.category}</span>}
          {closed ? (
            <span className="rounded bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-700">Closed</span>
          ) : d?.openNow != null ? (
            <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", d.openNow ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{d.openNow ? "Open now" : "Closed now"}</span>
          ) : null}
        </div>
      </DialogHeader>

      {d?.summary && <p className="text-sm text-slate-700">{d.summary}</p>}

      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-2.5 text-sm text-slate-700">
          {place.address && (
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
              <span>
                {place.address}
                {place.distanceKm != null && <span className="text-slate-400"> · {place.distanceKm} km away</span>}
              </span>
            </p>
          )}
          <Line icon={<Phone />} value={phone} href={phone ? `tel:${phone}` : undefined} />
          <Line icon={<Mail />} value={place.email} href={place.email ? `mailto:${place.email}` : undefined} />
          <Line icon={<Globe />} value={host} href={place.website} external />
          {place.googleMapsUrl && (
            <a href={place.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              Open in Google Maps <ExternalLink className="size-3.5" />
            </a>
          )}
          {place.serviceOptions && Object.values(place.serviceOptions).some((v) => v !== undefined) && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 border-t pt-2.5">
              <Flag on={place.serviceOptions.dineIn} label="Dine-in" />
              <Flag on={place.serviceOptions.takeout} label="Takeaway" />
              <Flag on={place.serviceOptions.delivery} label="Delivery" />
              <Flag on={place.serviceOptions.curbsidePickup} label="Curbside" />
            </div>
          )}
          {d && d.types.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t pt-2.5">
              {d.types.map((t) => (
                <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                  {t.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-800">
            <Clock className="size-4 text-slate-400" /> Opening hours
          </p>
          {details.isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading…
            </p>
          ) : d?.hours.length ? (
            <ul className="space-y-0.5 text-sm text-slate-600">
              {d.hours.map((h) => {
                const [day, ...rest] = h.split(": ");
                return (
                  <li key={h} className="flex justify-between gap-3">
                    <span className="font-medium text-slate-700">{day}</span>
                    <span className="text-right">{rest.join(": ")}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{place.placeId ? "Not listed on Google." : "Not available for leads added by hand or import."}</p>
          )}
        </div>
      </div>

      {details.isError && <p className="text-xs text-rose-700">Couldn&apos;t load more details from Google: {(details.error as Error).message}</p>}

      {d && d.reviews.length > 0 && (
        <div className="border-t pt-4">
          <p className="mb-2 text-sm font-medium text-slate-800">Recent Google reviews</p>
          <ul className="space-y-3">
            {d.reviews.map((r, i) => (
              <li key={i} className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-800">{r.author}</span>
                  {r.rating != null && (
                    <span className="inline-flex items-center gap-0.5 text-xs text-amber-700">
                      <Star className="size-3.5 fill-amber-400 text-amber-400" /> {r.rating}
                    </span>
                  )}
                  {r.when && <span className="text-xs text-muted-foreground">{r.when}</span>}
                </div>
                {r.text && <p className="line-clamp-4 text-slate-600">{r.text}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Line({ icon, value, href, external }: { icon: React.ReactNode; value?: string | null; href?: string; external?: boolean }) {
  return (
    <p className="flex items-center gap-2 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-slate-400">
      {icon}
      {value ? (
        <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="min-w-0 truncate hover:text-primary">
          {value}
        </a>
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
    </p>
  );
}

function Flag({ on, label }: { on?: boolean; label: string }) {
  if (on === undefined) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-600">
      {on ? <Check className="size-3.5 text-emerald-600" /> : <X className="size-3.5 text-rose-500" />}
      {label}
    </span>
  );
}
