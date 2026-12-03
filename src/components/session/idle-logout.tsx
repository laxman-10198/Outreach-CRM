"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const IDLE_TIMEOUT_MS = 15 * 60_000;
const WARNING_MS = 60_000;
/** Shared by every open tab, so activity in one tab keeps the others signed in. */
export const LAST_ACTIVITY_KEY = "lx_last_activity";
const LOGOUT_KEY = "lx_idle_logout";
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"] as const;

/** Called on sign-in so a stale timestamp from an earlier session doesn't sign the user straight out. */
export function markActive() {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
  } catch {}
}

const lastActivity = () => Number(localStorage.getItem(LAST_ACTIVITY_KEY) ?? 0);

/**
 * Signs the user out after 15 minutes without mouse, keyboard, touch or scroll activity, in this browser only.
 * Background polling doesn't count as activity, and campaigns keep running in the worker.
 */
export function IdleLogout() {
  const qc = useQueryClient();
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const warningRef = useRef(false);
  const doneRef = useRef(false);

  useEffect(() => {
    // Clears everything this tab holds for the session, then reloads onto the login page.
    const endSession = async (broadcast: boolean) => {
      if (doneRef.current) return;
      doneRef.current = true;
      qc.cancelQueries();
      if (broadcast) {
        // Wait for the cookie to be cleared: /login sends anyone still signed in back to the dashboard.
        await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", signal: AbortSignal.timeout(5000) }).catch(() => {});
        try {
          localStorage.setItem(LOGOUT_KEY, String(Date.now()));
        } catch {}
      }
      qc.clear();
      try {
        sessionStorage.clear();
        localStorage.removeItem(LAST_ACTIVITY_KEY);
      } catch {}
      window.location.replace(`/login?reason=idle&next=${encodeURIComponent(location.pathname)}`);
    };

    // Returning to a tab (or reopening the site) long after the last activity.
    const last = lastActivity();
    if (last && Date.now() - last >= IDLE_TIMEOUT_MS) {
      void endSession(true);
      return;
    }
    markActive();

    let lastWrite = Date.now();
    const onActivity = () => {
      if (warningRef.current) return; // while warned, only "Stay signed in" keeps the session
      const now = Date.now();
      if (now - lastWrite > 5_000) {
        lastWrite = now;
        markActive();
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOGOUT_KEY && e.newValue) void endSession(false);
    };

    // Checked every second rather than with one long timer, so it also catches time spent asleep or in a background tab.
    const tick = setInterval(() => {
      const idle = Date.now() - lastActivity();
      if (idle >= IDLE_TIMEOUT_MS) return void endSession(true);
      const warn = idle >= IDLE_TIMEOUT_MS - WARNING_MS;
      warningRef.current = warn;
      setSecondsLeft(warn ? Math.ceil((IDLE_TIMEOUT_MS - idle) / 1000) : null);
    }, 1000);

    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    window.addEventListener("storage", onStorage);
    return () => {
      clearInterval(tick);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity));
      window.removeEventListener("storage", onStorage);
    };
  }, [qc]);

  const stay = () => {
    markActive();
    warningRef.current = false;
    setSecondsLeft(null);
  };

  const signOutNow = () => {
    localStorage.setItem(LAST_ACTIVITY_KEY, "1"); // the next tick sees it as expired and runs the normal cleanup
  };

  return (
    <Dialog open={secondsLeft !== null} onOpenChange={(open) => !open && stay()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Are you still there?</DialogTitle>
          <DialogDescription>
            You&apos;ve been inactive for a while. For your security you&apos;ll be signed out in{" "}
            <span className="font-semibold text-slate-900 tabular-nums">{secondsLeft}s</span>.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={signOutNow}>
            Sign out now
          </Button>
          <Button onClick={stay}>Stay signed in</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
