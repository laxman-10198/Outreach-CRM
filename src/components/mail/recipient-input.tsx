"use client";

import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;

type LeadHit = { _id: string; name: string; email?: string | null };

/** Gmail-style recipients: chips for each address, typed or picked from your leads. */
export function RecipientInput({
  label,
  value,
  onChange,
  autoFocus,
  trailing,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  autoFocus?: boolean;
  trailing?: React.ReactNode;
}) {
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDeferredValue(text.trim());

  const hits = useQuery({
    queryKey: ["recipient-search", q],
    queryFn: () => api.get<{ items: LeadHit[] }>(`/api/leads?q=${encodeURIComponent(q)}&hasEmail=true&pageSize=6`).then((r) => r.items),
    enabled: focused && q.length >= 2,
    staleTime: 30_000,
  });
  const suggestions = (hits.data ?? []).filter((l) => l.email && !value.includes(l.email.toLowerCase()));

  const add = (raw: string) => {
    const parts = raw
      .split(/[,;\s]+/)
      .map((p) => (p.match(/<([^>]+)>/)?.[1] ?? p).trim().toLowerCase())
      .filter(Boolean);
    if (!parts.length) return;
    onChange([...new Set([...value, ...parts])]);
    setText("");
    setActive(0);
  };

  return (
    <div className="relative flex min-h-10 items-start gap-2 border-b px-3 py-1.5">
      <span className="pt-1.5 text-sm text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        {value.map((e) => (
          <span
            key={e}
            className={cn(
              "flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-sm",
              EMAIL.test(e) ? "bg-muted/60" : "border-rose-300 bg-rose-50 text-rose-700",
            )}
            title={EMAIL.test(e) ? e : "Not a valid email address"}
          >
            <span className="truncate">{e}</span>
            <button type="button" aria-label={`Remove ${e}`} onClick={() => onChange(value.filter((x) => x !== e))} className="rounded-full hover:bg-black/10">
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => (setText(e.target.value), setActive(0))}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            add(text);
          }}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (/[,;\s]/.test(t.trim())) {
              e.preventDefault();
              add(t);
            }
          }}
          onKeyDown={(e) => {
            if (suggestions.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              setActive((a) => (a + (e.key === "ArrowDown" ? 1 : suggestions.length - 1)) % suggestions.length);
              return;
            }
            if (e.key === "Enter" || e.key === "," || e.key === ";" || e.key === "Tab") {
              const pick = suggestions[active];
              if (e.key === "Enter" && pick?.email && text.trim().length >= 2) {
                e.preventDefault();
                add(pick.email);
                return;
              }
              if (text.trim()) {
                if (e.key !== "Tab") e.preventDefault();
                add(text);
              }
            } else if (e.key === "Backspace" && !text && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          className="h-7 min-w-[8rem] flex-1 bg-transparent text-sm outline-none"
          aria-label={label}
        />
      </div>
      {trailing}
      {focused && text.trim().length >= 2 && suggestions.length > 0 && (
        <ul className="absolute top-full left-10 z-30 mt-1 w-80 max-w-[calc(100%-3rem)] overflow-hidden rounded-lg border bg-popover shadow-lg">
          {suggestions.map((l, i) => (
            <li key={l._id}>
              <button
                type="button"
                // mousedown, so the pick happens before the input's blur commits the typed text
                onMouseDown={(e) => {
                  e.preventDefault();
                  add(l.email!);
                }}
                className={cn("flex w-full flex-col px-3 py-2 text-left text-sm", i === active ? "bg-muted" : "hover:bg-muted/60")}
              >
                <span className="truncate font-medium">{l.name}</span>
                <span className="truncate text-xs text-muted-foreground">{l.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const isEmail = (e: string) => EMAIL.test(e);
