"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useDebounce } from "@/hooks/use-debounce";
import { api, qs } from "@/lib/api-client";
import type { LocationSuggestion } from "@/lib/types";
import { cn } from "@/lib/utils";

export type PickedLocation = { label: string; lat: number; lng: number };

/** Location search backed by Places Autocomplete (proxied through our API — the key stays server-side). */
export function LocationAutocomplete({ value, onChange, className }: { value: PickedLocation | null; onChange: (l: PickedLocation) => void; className?: string }) {
  const [text, setText] = useState(value?.label ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [resolving, setResolving] = useState(false);
  // Places session token — created on first use (not during render/prerender).
  const session = useRef<string>("");
  const token = () => (session.current ||= crypto.randomUUID());
  const debounced = useDebounce(text, 250);
  const box = useRef<HTMLDivElement>(null);

  // Keep the input in sync when the location changes from outside (map click, history).
  const [syncedLabel, setSyncedLabel] = useState(value?.label);
  if (value?.label !== syncedLabel) {
    setSyncedLabel(value?.label);
    setText(value?.label ?? "");
  }
  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const { data, isFetching } = useQuery({
    queryKey: ["autocomplete", debounced],
    queryFn: () => api.get<{ suggestions: LocationSuggestion[] }>(`/api/places/autocomplete${qs({ q: debounced, session: token() })}`),
    enabled: open && debounced.trim().length >= 2 && debounced !== value?.label,
    staleTime: 60_000,
  });
  const items = data?.suggestions ?? [];

  async function pick(s: LocationSuggestion) {
    setOpen(false);
    setResolving(true);
    try {
      const loc = await api.get<PickedLocation>(`/api/places/location${qs({ placeId: s.placeId, session: token() })}`);
      onChange({ ...loc, label: [s.main, s.secondary].filter(Boolean).join(", ") });
      session.current = ""; // a session ends with the details call
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setResolving(false);
    }
  }

  return (
    <div ref={box} className={cn("relative", className)}>
      <MapPin className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls="loc-listbox"
        aria-label="Location"
        value={text}
        placeholder="City, area or address"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (!items.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(items.length - 1, a + 1));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          }
          if (e.key === "Enter") {
            e.preventDefault();
            pick(items[active]);
          }
          if (e.key === "Escape") setOpen(false);
        }}
        className="h-9 w-full rounded-lg border border-input bg-background pr-8 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {(isFetching || resolving) && <Loader2 className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      {open && items.length > 0 && (
        <ul id="loc-listbox" role="listbox" className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-lg">
          {items.map((s, i) => (
            <li
              key={s.placeId}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => (e.preventDefault(), pick(s))}
              onMouseEnter={() => setActive(i)}
              className={cn("cursor-pointer rounded-md px-2.5 py-2 text-sm", i === active && "bg-accent")}
            >
              <div className="font-medium text-slate-800">{s.main}</div>
              {s.secondary && <div className="text-xs text-muted-foreground">{s.secondary}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
