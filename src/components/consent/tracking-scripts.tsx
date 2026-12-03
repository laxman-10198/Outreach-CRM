"use client";

import { useEffect } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import type { Consent } from "@/lib/consent";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: any;
    _fbq?: any;
  }
}

// Each tracker is only used when its ID is configured *and* the visitor has opted in.
const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
const ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID;
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;

const configured = new Set<string>();

function ensureGtag() {
  if (window.gtag) return window.gtag;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js expects the `arguments` object itself, not an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  // Google Consent Mode v2: everything denied until the visitor's choice is applied below.
  window.gtag("consent", "default", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  window.gtag("js", new Date());
  return window.gtag;
}

function ensureFbq() {
  if (window.fbq) return window.fbq;
  const n: any = function (...args: unknown[]) {
    if (n.callMethod) n.callMethod(...args);
    else n.queue.push(args);
  };
  n.push = n;
  n.loaded = true;
  n.version = "2.0";
  n.queue = [];
  window.fbq = n;
  window._fbq = n;
  return n;
}

export function TrackingScripts({ consent }: { consent: Consent | null }) {
  const analytics = !!consent?.analytics && !!GA_ID;
  const ads = !!consent?.marketing && !!ADS_ID;
  const pixel = !!consent?.marketing && !!PIXEL_ID;
  const pathname = usePathname();

  // Apply (or withdraw) consent signals whenever the choice changes.
  useEffect(() => {
    if (window.gtag || analytics || ads) {
      const gtag = ensureGtag();
      gtag("consent", "update", {
        analytics_storage: consent?.analytics ? "granted" : "denied",
        ad_storage: consent?.marketing ? "granted" : "denied",
        ad_user_data: consent?.marketing ? "granted" : "denied",
        ad_personalization: consent?.marketing ? "granted" : "denied",
      });
      if (analytics && !configured.has(GA_ID!)) {
        configured.add(GA_ID!);
        gtag("config", GA_ID);
      }
      if (ads && !configured.has(ADS_ID!)) {
        configured.add(ADS_ID!);
        gtag("config", ADS_ID);
      }
    }
    if (window.fbq || pixel) {
      const fbq = ensureFbq();
      fbq("consent", consent?.marketing ? "grant" : "revoke");
      if (pixel && !configured.has(PIXEL_ID!)) {
        configured.add(PIXEL_ID!);
        fbq("init", PIXEL_ID);
      }
    }
  }, [consent, analytics, ads, pixel]);

  // Meta Pixel doesn't see client-side navigation on its own (GA4 does, via enhanced measurement).
  useEffect(() => {
    if (pixel) window.fbq?.("track", "PageView");
  }, [pixel, pathname]);

  return (
    <>
      {(analytics || ads) && <Script id="gtag-js" src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID ?? ADS_ID}`} strategy="afterInteractive" />}
      {pixel && <Script id="meta-pixel" src="https://connect.facebook.net/en_US/fbevents.js" strategy="afterInteractive" />}
    </>
  );
}
