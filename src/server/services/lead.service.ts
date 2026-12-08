import type { QueryFilter, Types } from "mongoose";
import type { LeadStatus } from "@/lib/constants";
import type { LeadFilter } from "@/lib/schemas";
import type { PlaceResult } from "@/lib/types";
import { Business, Contact, Lead, type BusinessDoc, type LeadDoc } from "../models";
import { escapeRegex, normalizeEmail, normalizePhone, websiteDomain } from "../lib/normalize";
import { badRequest } from "../lib/errors";
import { logActivity } from "./activity.service";
import { chargeUsage } from "./billing.service";
import { leadScore } from "./lead-score";

type BusinessInput = {
  googlePlaceId?: string;
  name: string;
  category?: string;
  primaryType?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  countryCode?: string;
  postalCode?: string;
  lat?: number;
  lng?: number;
  phone?: string;
  internationalPhone?: string;
  email?: string;
  emailSource?: "google" | "website" | "manual" | "import";
  website?: string;
  rating?: number;
  reviewCount?: number;
  priceLevel?: string;
  googleMapsUrl?: string;
  photoName?: string;
  businessStatus?: string;
  serviceOptions?: PlaceResult["serviceOptions"];
};

export function placeToBusinessInput(p: PlaceResult): BusinessInput {
  return {
    googlePlaceId: p.placeId,
    name: p.name,
    category: p.category,
    primaryType: p.primaryType,
    address: p.address,
    city: p.city,
    state: p.state,
    country: p.country,
    countryCode: p.countryCode,
    postalCode: p.postalCode,
    lat: p.lat,
    lng: p.lng,
    phone: p.phone,
    internationalPhone: p.internationalPhone,
    website: p.website,
    rating: p.rating,
    reviewCount: p.reviewCount,
    priceLevel: p.priceLevel,
    googleMapsUrl: p.googleMapsUrl,
    photoName: p.photoName,
    businessStatus: p.businessStatus,
    serviceOptions: p.serviceOptions,
  };
}

/** The de-duplication keys for a business. Missing keys are simply absent. */
export function dedupeKeys(b: BusinessInput) {
  return {
    googlePlaceId: b.googlePlaceId || undefined,
    normalizedPhone: normalizePhone(b.internationalPhone ?? b.phone, b.countryCode),
    normalizedEmail: normalizeEmail(b.email),
    websiteDomain: websiteDomain(b.website),
  };
}

type Keys = ReturnType<typeof dedupeKeys>;
const keyOr = (k: Keys) =>
  (Object.entries(k) as [keyof Keys, string | undefined][]).filter(([, v]) => v).map(([f, v]) => ({ [f]: v }));

function businessDoc(b: BusinessInput, keys: Keys) {
  const doc: Record<string, unknown> = { ...b };
  delete doc.lat;
  delete doc.lng;
  if (b.lat != null && b.lng != null) doc.location = { type: "Point", coordinates: [b.lng, b.lat] };
  for (const [k, v] of Object.entries(keys)) if (v) doc[k] = v;
  for (const k of Object.keys(doc)) if (doc[k] === undefined || doc[k] === null || doc[k] === "") delete doc[k];
  return doc;
}

/** Fill gaps on an existing business; refresh volatile Google data. Unique-key fields are only set if free. */
async function mergeInto(existing: BusinessDoc, incoming: Record<string, unknown>) {
  const volatile = ["rating", "reviewCount", "googleMapsUrl", "photoName", "businessStatus", "serviceOptions", "priceLevel"];
  const set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (v === undefined) continue;
    const current = (existing as unknown as Record<string, unknown>)[k];
    if (volatile.includes(k) || current === undefined || current === null || current === "") set[k] = v;
  }
  const uniqueFields = ["googlePlaceId", "normalizedPhone", "normalizedEmail", "websiteDomain"];
  const safe = Object.fromEntries(Object.entries(set).filter(([k]) => !uniqueFields.includes(k)));
  if (Object.keys(safe).length) await Business.updateOne({ _id: existing._id }, { $set: safe });
  // Try unique fields individually — another record may already own one of them.
  for (const f of uniqueFields) {
    if (set[f] === undefined) continue;
    try {
      await Business.updateOne({ _id: existing._id }, { $set: { [f]: set[f] } });
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
  }
  return (await Business.findById(existing._id).lean())!;
}

function leadFields(b: BusinessDoc) {
  return {
    name: b.name,
    category: b.category ?? undefined,
    city: b.city ?? undefined,
    state: b.state ?? undefined,
    country: b.country ?? undefined,
    phone: b.internationalPhone ?? b.phone ?? undefined,
    email: b.email ?? undefined,
    website: b.website ?? undefined,
    rating: b.rating ?? undefined,
    reviewCount: b.reviewCount ?? undefined,
    photoName: b.photoName ?? undefined,
    score: leadScore(b),
  };
}

async function ensurePrimaryContact(lead: { _id: Types.ObjectId }, b: BusinessDoc) {
  const existing = await Contact.findOne({ lead: lead._id, isPrimary: true });
  const phone = b.internationalPhone ?? b.phone ?? undefined;
  if (!existing) {
    await Contact.create({
      lead: lead._id,
      business: b._id,
      isPrimary: true,
      name: b.name,
      email: b.email ?? undefined,
      normalizedEmail: b.normalizedEmail ?? undefined,
      phone,
      normalizedPhone: b.normalizedPhone ?? undefined,
    });
    return;
  }
  const set: Record<string, unknown> = {};
  if (!existing.email && b.email) Object.assign(set, { email: b.email, normalizedEmail: b.normalizedEmail });
  if (!existing.phone && phone) Object.assign(set, { phone, normalizedPhone: b.normalizedPhone });
  if (Object.keys(set).length) await Contact.updateOne({ _id: existing._id }, { $set: set });
}

export type UpsertOutcome = { leadId: Types.ObjectId; businessId: Types.ObjectId; outcome: "created" | "merged" | "existing" };

/**
 * Creates or merges one business and guarantees exactly one lead for it *per user*.
 * The business is shared de-dup memory; the lead (status, notes, history) is private to its owner.
 * Relies on unique indexes as the final guard against races.
 */
/** Every lead must be reachable: it needs at least a phone number, email or website. */
export const hasContactDetails = (r: { phone?: string | null; internationalPhone?: string | null; email?: string | null; website?: string | null }) =>
  Boolean(r.phone?.trim() || r.internationalPhone?.trim() || r.email?.trim() || r.website?.trim());

export async function upsertBusinessAsLead(
  input: BusinessInput,
  ctx: { userId: string; company?: string | null; source: "GOOGLE_PLACES" | "IMPORT" | "MANUAL" },
): Promise<UpsertOutcome> {
  if (!hasContactDetails(input)) throw badRequest("A lead needs at least a phone number, email or website");
  const keys = dedupeKeys(input);
  const doc = businessDoc(input, keys);
  const or = keyOr(keys);

  let business: BusinessDoc | null = or.length ? await Business.findOne({ $or: or }).lean() : null;
  let isNewBusiness = false;
  if (business) {
    business = await mergeInto(business, doc);
  } else {
    try {
      business = (await Business.create(doc)).toObject() as BusinessDoc;
      isNewBusiness = true;
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
      const raced = await Business.findOne({ $or: or }).lean();
      if (!raced) throw e;
      business = await mergeInto(raced, doc);
    }
  }

  const fields = leadFields(business);
  const own = { business: business._id, owner: ctx.userId };
  const found = await Lead.findOne(own).select("_id").lean();
  let lead: { _id: Types.ObjectId };
  let outcome: UpsertOutcome["outcome"];
  if (found) {
    lead = { _id: found._id };
    await Lead.updateOne({ _id: lead._id }, { $set: fields });
    outcome = "existing";
    await logActivity({
      lead: lead._id,
      business: business._id,
      type: "LEAD_MERGED",
      description: "Matched an existing business — details refreshed, no duplicate created.",
      user: ctx.userId,
    });
  } else {
    try {
      const created = await Lead.create({ ...fields, business: business._id, source: ctx.source, createdBy: ctx.userId, owner: ctx.userId });
      lead = { _id: created._id };
      outcome = isNewBusiness ? "created" : "merged";
      // Each new lead is billed to the company; re-adding a lead it already has is free.
      await chargeUsage({ company: ctx.company, user: ctx.userId, kind: "lead_added", meta: { leadId: String(created._id), source: ctx.source } });
      await logActivity({
        lead: lead._id,
        business: business._id,
        type: "LEAD_CREATED",
        description: ctx.source === "GOOGLE_PLACES" ? "Added from Lead Search" : ctx.source === "IMPORT" ? "Imported from file" : "Created manually",
        user: ctx.userId,
      });
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
      const raced = await Lead.findOne(own).select("_id").lean();
      if (!raced) throw e;
      lead = { _id: raced._id };
      outcome = "existing";
    }
  }
  await ensurePrimaryContact(lead, business);
  return { leadId: lead._id, businessId: business._id, outcome };
}

/**
 * Add search results to the CRM. Removes in-batch duplicates (same place id,
 * phone, email or website domain) first, then merges against existing records.
 */
export async function importPlaces(places: PlaceResult[], userId: string, company?: string | null) {
  const seen = { googlePlaceId: new Set<string>(), normalizedPhone: new Set<string>(), normalizedEmail: new Set<string>(), websiteDomain: new Set<string>() };
  const unique: BusinessInput[] = [];
  let duplicatesInBatch = 0;

  let noContact = 0;
  for (const p of places) {
    const input = placeToBusinessInput(p);
    if (!hasContactDetails(input)) {
      noContact++;
      continue;
    }
    const keys = dedupeKeys(input);
    const dup = (Object.keys(seen) as (keyof typeof seen)[]).some((k) => keys[k] && seen[k].has(keys[k]!));
    if (dup) {
      duplicatesInBatch++;
      continue;
    }
    (Object.keys(seen) as (keyof typeof seen)[]).forEach((k) => keys[k] && seen[k].add(keys[k]!));
    unique.push(input);
  }

  const result = {
    created: 0,
    merged: 0,
    alreadyInCrm: 0,
    duplicatesInBatch,
    noContact,
    leadIds: [] as string[],
    byPlaceId: {} as Record<string, string>,
    needsEnrichment: [] as string[],
  };
  for (const input of unique) {
    const r = await upsertBusinessAsLead(input, { userId, company, source: "GOOGLE_PLACES" });
    result.leadIds.push(String(r.leadId));
    if (input.googlePlaceId) result.byPlaceId[input.googlePlaceId] = String(r.leadId);
    if (r.outcome === "created") result.created++;
    else if (r.outcome === "merged") result.merged++;
    else result.alreadyInCrm++;
    if (input.website && !input.email) result.needsEnrichment.push(String(r.businessId));
  }
  return result;
}

/** Marks which search results already exist in *this user's* CRM, matching on any dedupe key. */
export async function annotateExisting(results: PlaceResult[], userId: string) {
  if (!results.length) return results;
  const placeIds = results.map((r) => r.placeId);
  const phones = results.map((r) => normalizePhone(r.internationalPhone ?? r.phone, r.countryCode)).filter(Boolean) as string[];
  const domains = results.map((r) => websiteDomain(r.website)).filter(Boolean) as string[];
  const found = await Business.find({
    $or: [{ googlePlaceId: { $in: placeIds } }, { normalizedPhone: { $in: phones } }, { websiteDomain: { $in: domains } }],
  })
    .select("_id googlePlaceId normalizedPhone websiteDomain email")
    .lean();
  if (!found.length) return results.map((r) => ({ ...r, existingLeadId: null }));
  const leads = await Lead.find({ business: { $in: found.map((b) => b._id) }, owner: userId }).select("_id business").lean();
  const leadByBiz = new Map(leads.map((l) => [String(l.business), String(l._id)]));
  return results.map((r) => {
    const phone = normalizePhone(r.internationalPhone ?? r.phone, r.countryCode);
    const domain = websiteDomain(r.website);
    const b = found.find(
      (x) => x.googlePlaceId === r.placeId || (phone && x.normalizedPhone === phone) || (domain && x.websiteDomain === domain),
    );
    return { ...r, email: r.email ?? b?.email ?? undefined, existingLeadId: b ? (leadByBiz.get(String(b._id)) ?? null) : null };
  });
}

export function buildLeadQuery(f: Partial<LeadFilter>): QueryFilter<LeadDoc> {
  const q: Record<string, unknown> = {};
  if (f.status) q.status = f.status;
  if (f.category) q.category = new RegExp(`^${escapeRegex(f.category)}$`, "i");
  if (f.city) q.city = new RegExp(`^${escapeRegex(f.city)}`, "i");
  if (f.hasEmail === true) q.email = { $exists: true, $nin: [null, ""] };
  if (f.hasEmail === false) q.email = { $in: [null, ""] };
  if (f.hasPhone === true) q.phone = { $exists: true, $nin: [null, ""] };
  if (f.hasPhone === false) q.phone = { $in: [null, ""] };
  if (f.q) {
    const rx = new RegExp(escapeRegex(f.q), "i");
    q.$or = [{ name: rx }, { email: rx }, { phone: rx }, { city: rx }, { category: rx }];
  }
  return q as QueryFilter<LeadDoc>;
}

export async function changeLeadStatus(leadId: string | Types.ObjectId, status: LeadStatus, userId?: string, reason?: string) {
  const lead = await Lead.findById(leadId).select("status").lean();
  if (!lead || lead.status === status) return false;
  await Lead.updateOne(
    { _id: leadId },
    { $set: { status, ...(status === "CONVERTED" ? { convertedAt: new Date() } : {}) } },
  );
  await logActivity({
    lead: leadId,
    type: "STATUS_CHANGED",
    title: `Status changed to ${status.replace(/_/g, " ").toLowerCase()}`,
    description: reason ?? `From ${lead.status.replace(/_/g, " ").toLowerCase()}`,
    user: userId,
    meta: { from: lead.status, to: status },
  });
  return true;
}

/** Keeps denormalised lead fields in sync after a business changes (every user's lead for it). */
export async function syncLeadFromBusiness(businessId: string | Types.ObjectId) {
  const b = await Business.findById(businessId).lean();
  if (!b) return;
  await Lead.updateMany({ business: b._id }, { $set: leadFields(b) });
  const leads = await Lead.find({ business: b._id }).select("_id").lean();
  for (const lead of leads) await ensurePrimaryContact(lead, b);
}
