"use client";

import { useState } from "react";
import { Maximize2, Minimize2, Minus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MailComposer } from "./mail-composer";
import { draftSource, type ComposeRequest } from "./types";

/**
 * Gmail-style "New message" window, docked bottom right; can be minimised or opened full size.
 * ✕ keeps what was written in Drafts; the bin discards it.
 */
type Size = "normal" | "min" | "max";

export function ComposeWindow({ request, onClose }: { request: ComposeRequest; onClose: () => void }) {
  const [size, setSize] = useState<Size>("normal");
  const source = request.source ?? (request.draft ? draftSource(request.draft) : undefined);
  const title = request.mode === "forward" ? "Forward" : request.mode === "new" ? (request.draft ? "Draft" : "New message") : "Reply";

  return (
    <>
      {size === "max" && <div className="fixed inset-0 z-40 bg-black/30" onClick={() => setSize("normal")} />}
      <div
        role="dialog"
        aria-label={title}
        className={cn(
          "fixed z-50 overflow-hidden border bg-card shadow-2xl",
          size === "max"
            ? "inset-2 rounded-xl sm:inset-8 lg:inset-x-[10%]"
            : size === "min"
              ? "right-4 bottom-0 w-72 rounded-t-xl"
              : "inset-0 sm:inset-auto sm:right-4 sm:bottom-0 sm:h-[min(660px,calc(100vh-5rem))] sm:w-[620px] sm:rounded-t-xl",
        )}
      >
        <MailComposer
          mode={request.mode}
          source={source}
          initialTo={request.to}
          draft={request.draft}
          fromAccount={request.fromAccount}
          editorHeight={size === "max" ? 440 : 240}
          onSent={onClose}
          onDiscard={onClose}
          onClose={onClose}
          collapsed={size === "min"}
          fill
          className="h-full"
          header={<TitleBar title={title} size={size} setSize={setSize} />}
        />
      </div>
    </>
  );
}

function TitleBar({
  title,
  size,
  setSize,
  close,
}: {
  title: string;
  size: Size;
  setSize: (s: Size) => void;
  close?: () => void;
  discard?: () => void;
}) {
  return (
    <header className="flex h-10 shrink-0 cursor-pointer items-center gap-1 bg-slate-800 pr-1 pl-4 text-sm text-white" onClick={() => size === "min" && setSize("normal")}>
      <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
      <button
        type="button"
        className="rounded p-1.5 hover:bg-white/15"
        aria-label={size === "min" ? "Restore" : "Minimise"}
        onClick={(e) => (e.stopPropagation(), setSize(size === "min" ? "normal" : "min"))}
      >
        <Minus className="size-4" />
      </button>
      <button
        type="button"
        className="hidden rounded p-1.5 hover:bg-white/15 sm:block"
        aria-label={size === "max" ? "Exit full screen" : "Full screen"}
        onClick={(e) => (e.stopPropagation(), setSize(size === "max" ? "normal" : "max"))}
      >
        {size === "max" ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
      </button>
      <button
        type="button"
        className="rounded p-1.5 hover:bg-white/15"
        aria-label="Save and close"
        title="Save to Drafts and close"
        onClick={(e) => (e.stopPropagation(), close?.())}
      >
        <X className="size-4" />
      </button>
    </header>
  );
}
