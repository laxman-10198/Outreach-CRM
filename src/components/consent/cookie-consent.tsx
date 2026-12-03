"use client";

import { createContext, useContext, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { readConsent, subscribeConsent, writeConsent, type Consent } from "@/lib/consent";
import { TrackingScripts } from "./tracking-scripts";

type Ctx = { consent: Consent | null; openPreferences: () => void };
const ConsentContext = createContext<Ctx>({ consent: null, openPreferences: () => {} });
export const useConsent = () => useContext(ConsentContext);

const CATEGORIES = [
  {
    key: "essential",
    title: "Essential",
    text: "Needed for the website to work. They can't be switched off.",
    items: ["Login and session", "Authentication", "Security (CSRF protection, inactivity sign-out)", "Your cookie preferences"],
  },
  {
    key: "analytics",
    title: "Analytics",
    text: "Help us understand how visitors use the website so we can improve it.",
    items: ["Google Analytics", "Visitor statistics", "Conversion tracking"],
  },
  {
    key: "marketing",
    title: "Marketing",
    text: "Used to measure our ads and show you relevant ads on other websites.",
    items: ["Meta Pixel", "Google Ads conversion tracking", "Remarketing"],
  },
] as const;

/** `undefined` on the server and during hydration, so the banner never renders into the static HTML. */
const getServerSnapshot = () => undefined;

export function CookieConsentProvider({ children }: { children: React.ReactNode }) {
  const consent = useSyncExternalStore(subscribeConsent, readConsent, getServerSnapshot);
  const [prefsOpen, setPrefsOpen] = useState(false);

  return (
    <ConsentContext.Provider value={{ consent: consent ?? null, openPreferences: () => setPrefsOpen(true) }}>
      {children}
      {consent !== undefined && <TrackingScripts consent={consent} />}
      {consent === null && !prefsOpen && <CookieBanner onManage={() => setPrefsOpen(true)} />}
      <PreferencesDialog open={prefsOpen} onOpenChange={setPrefsOpen} consent={consent ?? null} />
    </ConsentContext.Provider>
  );
}

function CookieBanner({ onManage }: { onManage: () => void }) {
  return (
    <div role="region" aria-label="Cookie consent" className="fixed inset-x-3 bottom-3 z-50 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:max-w-md">
      <div className="rounded-2xl border bg-white p-5 shadow-2xl ring-1 ring-slate-900/5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-full bg-teal-50 text-teal-700">
            <Cookie className="size-5" />
          </span>
          <h2 className="text-base font-semibold text-[#0f2a4a]">We use cookies</h2>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          We use essential cookies to make our website work and optional cookies to understand website usage and improve your experience.{" "}
          <Link href="/cookies" className="font-medium text-teal-700 hover:underline">
            Cookie policy
          </Link>
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Button onClick={() => writeConsent({ analytics: true, marketing: true })}>Accept All</Button>
          <Button variant="outline" onClick={() => writeConsent({ analytics: false, marketing: false })}>
            Reject Non-Essential
          </Button>
          <Button variant="ghost" className="sm:col-span-2" onClick={onManage}>
            Manage Preferences
          </Button>
        </div>
      </div>
    </div>
  );
}

function PreferencesDialog({ open, onOpenChange, consent }: { open: boolean; onOpenChange: (o: boolean) => void; consent: Consent | null }) {
  const [choice, setChoice] = useState({ analytics: false, marketing: false });
  const [wasOpen, setWasOpen] = useState(open);
  // Start from the saved choice each time the dialog opens.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setChoice({ analytics: consent?.analytics ?? false, marketing: consent?.marketing ?? false });
  }

  const save = (c: { analytics: boolean; marketing: boolean }) => {
    writeConsent(c);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cookie preferences</DialogTitle>
          <DialogDescription>
            Choose which cookies we can use. You can change this at any time from &ldquo;Cookie settings&rdquo; at the bottom of the page.
          </DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[55vh] gap-3 overflow-y-auto">
          {CATEGORIES.map((cat) => {
            const essential = cat.key === "essential";
            const checked = essential ? true : choice[cat.key];
            const id = `consent-${cat.key}`;
            return (
              <div key={cat.key} className="rounded-xl border p-4">
                <div className="flex items-center justify-between gap-4">
                  <label htmlFor={id} className="font-medium text-slate-900">
                    {cat.title}
                    {essential && <span className="ml-2 text-xs font-normal text-slate-500">Always on</span>}
                  </label>
                  <Switch
                    id={id}
                    checked={checked}
                    disabled={essential}
                    onCheckedChange={(v) => !essential && setChoice((c) => ({ ...c, [cat.key]: v }))}
                  />
                </div>
                <p className="mt-1 text-sm text-slate-600">{cat.text}</p>
                <ul className="mt-2 list-disc pl-5 text-xs text-slate-500">
                  {cat.items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => save({ analytics: false, marketing: false })}>
            Reject Non-Essential
          </Button>
          <Button variant="outline" onClick={() => save(choice)}>
            Save preferences
          </Button>
          <Button onClick={() => save({ analytics: true, marketing: true })}>Accept All</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Lets visitors reopen the preferences (withdrawing consent must be as easy as giving it). */
export function CookieSettingsButton({ className }: { className?: string }) {
  const { openPreferences } = useConsent();
  return (
    <button type="button" onClick={openPreferences} className={className ?? "hover:text-teal-700 hover:underline"}>
      Cookie settings
    </button>
  );
}
