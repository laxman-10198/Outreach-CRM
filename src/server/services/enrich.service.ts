import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Business, Lead } from "../models";
import { normalizeEmail, websiteDomain } from "../lib/normalize";
import { syncLeadFromBusiness } from "./lead.service";
import { logActivity } from "./activity.service";

/**
 * Finds a *publicly published* contact email on a business's own website
 * (homepage + a contact page). SSRF-guarded: public http(s) hosts only,
 * short timeouts, size cap, no redirects to private addresses.
 */

function isPrivateIp(ip: string) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v === "::";
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function assertPublicUrl(raw: string) {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Unsupported protocol");
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("Unsupported port");
  const addrs = await lookup(url.hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error("Blocked host");
  return url;
}

async function fetchPage(raw: string, hops = 0): Promise<string> {
  const url = await assertPublicUrl(raw);
  const res = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; LeadCRM-ContactFinder/1.0)", Accept: "text/html" },
  });
  if (res.status >= 300 && res.status < 400 && res.headers.get("location") && hops < 3) {
    return fetchPage(new URL(res.headers.get("location")!, url).toString(), hops + 1);
  }
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) return "";
  const reader = res.body?.getReader();
  if (!reader) return "";
  let html = "";
  const decoder = new TextDecoder();
  while (html.length < 600_000) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }
  reader.cancel().catch(() => {});
  return html;
}

const IGNORE = /(example\.|sentry|wixpress|\.png|\.jpg|\.jpeg|\.gif|\.webp|\.svg|godaddy|domain\.com|yourname|email\.com)/i;

export function extractEmails(html: string, domain?: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/mailto:([^"'?>\s]+)/gi)) found.add(decodeURIComponent(m[1]));
  for (const m of html.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,24}/gi)) found.add(m[0]);
  const emails = [...found].map((e) => normalizeEmail(e)).filter((e): e is string => Boolean(e) && !IGNORE.test(e!));
  // Prefer an address on the business's own domain, then generic role inboxes.
  return emails.sort((a, b) => {
    const score = (e: string) => (domain && e.endsWith(`@${domain}`) ? 0 : 2) + (/^(info|contact|hello|sales|office|admin)@/.test(e) ? 0 : 1);
    return score(a) - score(b);
  });
}

export async function enrichBusinessEmail(businessId: string) {
  const b = await Business.findById(businessId).lean();
  if (!b?.website || b.email) return null;
  const domain = websiteDomain(b.website);
  if (!domain) return null; // shared platforms (facebook, linktree…) — skip
  const home = b.website.startsWith("http") ? b.website : `https://${b.website}`;
  let emails: string[] = [];
  try {
    const html = await fetchPage(home);
    emails = extractEmails(html, domain);
    if (!emails.length) {
      const contactPath = html.match(/href="([^"]*contact[^"]*)"/i)?.[1];
      const contactUrl = contactPath ? new URL(contactPath, home).toString() : new URL("/contact", home).toString();
      emails = extractEmails(await fetchPage(contactUrl), domain);
    }
  } catch {
    // unreachable sites are common; just mark as attempted
  }
  await Business.updateOne({ _id: b._id }, { $set: { enrichedAt: new Date() } });
  for (const email of emails.slice(0, 3)) {
    try {
      await Business.updateOne({ _id: b._id, email: { $in: [null, ""] } }, { $set: { email, normalizedEmail: email, emailSource: "website" } });
      await syncLeadFromBusiness(b._id);
      const leads = await Lead.find({ business: b._id }).select("_id").lean();
      for (const lead of leads) await logActivity({ lead: lead._id, type: "LEAD_UPDATED", title: "Public email found", description: `${email} (from the business website)` });
      return email;
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e; // email belongs to another business — try next
    }
  }
  return null;
}
