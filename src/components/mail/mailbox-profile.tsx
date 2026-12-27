"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { AlertCircle, CheckCircle2, Mail, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Mailbox } from "./types";

const COLORS = ["bg-sky-600", "bg-emerald-600", "bg-violet-600", "bg-amber-600", "bg-rose-600", "bg-teal-600"];

function colorOf(email: string) {
  let h = 0;
  for (const c of email) h = (h * 31 + c.charCodeAt(0)) | 0;
  return COLORS[Math.abs(h) % COLORS.length];
}

function initialOf(m: Mailbox) {
  return (m.displayName?.trim() || m.email).charAt(0).toUpperCase();
}

function MailboxAvatar({ m, className }: { m: Mailbox; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full font-semibold text-white", colorOf(m.email), className)} aria-hidden>
      {initialOf(m)}
    </span>
  );
}

function healthOf(m: Mailbox): { ok: boolean; text: string } {
  if (m.connected === false) return { ok: false, text: m.sendError || "Sending is failing. Reconnect this mailbox." };
  if (m.error) return { ok: false, text: m.error };
  if (!m.enabled) return { ok: true, text: "Sending works. Reading replies is turned off." };
  return {
    ok: true,
    text: m.lastSyncAt ? `Connected · replies checked ${formatDistanceToNow(new Date(m.lastSyncAt), { addSuffix: true })}` : "Connected · replies not checked yet",
  };
}

/**
 * Gmail-style account button for the top right of the Inbox: the mailbox in view and how it is set up.
 * Admins switch mailboxes here (one at a time), like switching Gmail accounts.
 */
export function MailboxProfile({ mailboxes, current, onSwitch }: { mailboxes: Mailbox[]; current?: string; onSwitch?: (id: string) => void }) {
  if (!mailboxes.length) {
    return (
      <Button variant="outline" render={<Link href="/email" />}>
        <Mail /> Connect a mailbox
      </Button>
    );
  }
  const main = mailboxes.find((m) => m.id === current) ?? mailboxes[0];
  const anyProblem = mailboxes.some((m) => !healthOf(m).ok);

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="relative flex items-center gap-2 rounded-full border bg-background py-1 pr-3 pl-1 text-left shadow-xs transition hover:bg-muted"
            aria-label={`Mailbox: ${main.email}`}
          />
        }
      >
        <MailboxAvatar m={main} className="size-8 text-sm" />
        <span className="hidden max-w-56 truncate text-sm font-medium sm:block">{main.email}</span>
        {anyProblem && <span className="absolute top-0.5 left-7 size-2.5 rounded-full bg-amber-500 ring-2 ring-background" aria-label="Needs attention" />}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-0 p-0">
        <div className="flex flex-col items-center gap-1 border-b px-4 pt-5 pb-4 text-center">
          <MailboxAvatar m={main} className="size-16 text-2xl" />
          <p className="mt-2 font-semibold">{main.displayName || main.email.split("@")[0]}</p>
          <p className="text-sm text-muted-foreground">{main.email}</p>
          {(main.owner || main.company) && <p className="text-xs text-muted-foreground">{[main.owner ?? "No employee", main.company].filter(Boolean).join(" · ")}</p>}
        </div>
        {onSwitch && mailboxes.length > 1 && <p className="px-4 pt-2 text-xs font-medium text-muted-foreground">Switch mailbox</p>}
        <ul className="max-h-80 divide-y overflow-y-auto">
          {mailboxes.map((m) => {
            const h = healthOf(m);
            return (
              <li
                key={m.id}
                className={cn("space-y-1.5 px-4 py-3 text-sm", onSwitch && "cursor-pointer hover:bg-muted", m.id === main.id && onSwitch && mailboxes.length > 1 && "bg-sky-50")}
                onClick={onSwitch && m.id !== main.id ? () => onSwitch(m.id) : undefined}
                role={onSwitch ? "button" : undefined}
                tabIndex={onSwitch ? 0 : undefined}
                onKeyDown={onSwitch && m.id !== main.id ? (e) => (e.key === "Enter" || e.key === " ") && onSwitch(m.id) : undefined}
                aria-current={m.id === main.id ? "true" : undefined}
              >
                <div className="flex items-center gap-2">
                  <MailboxAvatar m={m} className="size-7 text-xs" />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m.email}</p>
                    {(m.owner || m.company) && <p className="truncate text-xs text-muted-foreground">{[m.owner ?? "No employee", m.company].filter(Boolean).join(" · ")}</p>}
                    <p className="text-xs text-muted-foreground">
                      {m.type === "GMAIL" ? "Gmail" : "SMTP / IMAP"}
                      {m.dailyLimit ? ` · up to ${m.dailyLimit} emails a day` : ""}
                    </p>
                  </div>
                </div>
                {m.displayName && <p className="text-xs text-muted-foreground">Sends as &ldquo;{m.displayName}&rdquo;</p>}
                {m.replyTo && <p className="text-xs text-muted-foreground">Replies go to {m.replyTo}</p>}
                <p className={cn("flex items-start gap-1.5 text-xs", h.ok ? "text-emerald-700" : "text-amber-700")}>
                  {h.ok ? <CheckCircle2 className="mt-px size-3.5 shrink-0" /> : <AlertCircle className="mt-px size-3.5 shrink-0" />}
                  {h.text}
                </p>
              </li>
            );
          })}
        </ul>
        <div className="border-t p-2">
          <Button variant="ghost" className="w-full justify-start" render={<Link href="/email" />}>
            <Settings /> Mailbox settings
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
