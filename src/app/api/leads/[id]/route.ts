import { leadUpdateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import type { SessionUser } from "@/server/lib/auth";
import { badRequest, notFound } from "@/server/lib/errors";
import { canSee } from "@/server/lib/scope";
import { normalizeEmail, normalizePhone, websiteDomain } from "@/server/lib/normalize";
import { Activity, Business, CampaignMessage, Contact, FollowUp, Lead, WaConversation } from "@/server/models";
import { logActivity } from "@/server/services/activity.service";
import { changeLeadStatus, hasContactDetails, syncLeadFromBusiness } from "@/server/services/lead.service";

/** Loads a lead the user may see, or 404s. */
async function visibleLead(user: SessionUser, id: string) {
  const lead = await Lead.findById(id);
  if (!lead || !canSee(user, lead.owner)) throw notFound("Lead not found");
  return lead;
}

export const GET = authed<{ id: string }>({}, async ({ user, params }) => {
  const lead = await Lead.findById(params.id).populate("owner", "name").lean();
  const ownerId = (lead?.owner as { _id?: unknown } | null)?._id;
  if (!lead || !canSee(user, ownerId)) throw notFound("Lead not found");
  const [business, contacts, followUps, messageCounts, chats] = await Promise.all([
    Business.findById(lead.business).lean(),
    Contact.find({ lead: lead._id }).sort({ isPrimary: -1 }).lean(),
    FollowUp.find({ lead: lead._id }).sort({ dueAt: 1 }).populate("assignee", "name").lean(),
    CampaignMessage.aggregate([{ $match: { lead: lead._id } }, { $group: { _id: "$channel", n: { $sum: 1 } } }]),
    WaConversation.find({ lead: lead._id }).sort({ lastMessageAt: -1 }).select("_id unreadCount lastMessageAt whatsappAccount").populate("whatsappAccount", "name displayPhone").lean(),
  ]);
  return {
    lead,
    business,
    contacts,
    followUps,
    messageCounts: Object.fromEntries(messageCounts.map((m) => [m._id, m.n])),
    whatsappChats: chats.map((c) => {
      const a = c.whatsappAccount as unknown as { name?: string; displayPhone?: string } | null;
      return { id: String(c._id), unread: c.unreadCount ?? 0, lastMessageAt: c.lastMessageAt ?? null, number: a?.displayPhone ?? a?.name ?? null };
    }),
  };
});

export const PATCH = authed<{ id: string }>({ feature: "leads" }, async ({ req, user, params }) => {
  const body = await parseBody(req, leadUpdateSchema);
  const lead = await visibleLead(user, params.id);
  // Don't let an edit remove the last way to reach the lead.
  const after = {
    phone: body.phone !== undefined ? body.phone : lead.phone,
    email: body.email !== undefined ? body.email : lead.email,
    website: body.website !== undefined ? body.website : lead.website,
  };
  if ((body.phone !== undefined || body.email !== undefined || body.website !== undefined) && !hasContactDetails(after)) {
    throw badRequest("Keep at least one way to reach this lead: phone, email or website");
  }

  if (body.status) await changeLeadStatus(lead._id, body.status, user.id);
  const leadSet: Record<string, unknown> = {};
  if (body.notes !== undefined) leadSet.notes = body.notes;
  if (body.tags !== undefined) leadSet.tags = body.tags;
  if (Object.keys(leadSet).length) await Lead.updateOne({ _id: lead._id }, { $set: leadSet });

  if (body.whatsappConsent) {
    const optIn = body.whatsappConsent.status === "OPTED_IN";
    const now = new Date();
    await Contact.updateOne(
      { lead: lead._id, isPrimary: true },
      optIn
        ? { $set: { whatsappOptOut: false, whatsappOptInAt: now, whatsappOptInSource: body.whatsappConsent.source }, $unset: { optOutAt: 1 } }
        : { $set: { whatsappOptOut: true, optOutAt: now } },
    );
    await logActivity({
      lead: lead._id,
      type: optIn ? "LEAD_UPDATED" : "OPTED_OUT",
      title: optIn ? "WhatsApp opt-in recorded" : "Opted out of WhatsApp",
      description: optIn ? `Source: ${body.whatsappConsent.source.replace("_", " ").toLowerCase()}` : `Recorded by ${user.name}`,
      channel: "WHATSAPP",
      user: user.id,
    });
    await audit(req, user.id, "lead.whatsapp_consent", "lead", params.id, body.whatsappConsent);
  }

  // Contact details live on the business (the de-dup record) and flow back to the lead.
  const bizSet: Record<string, unknown> = {};
  const bizUnset: Record<string, 1> = {};
  if (body.email !== undefined) {
    const n = normalizeEmail(body.email);
    if (n) Object.assign(bizSet, { email: body.email, normalizedEmail: n, emailSource: "manual" });
    else Object.assign(bizUnset, { email: 1, normalizedEmail: 1 });
  }
  if (body.phone !== undefined) {
    const n = normalizePhone(body.phone);
    if (n) Object.assign(bizSet, { phone: body.phone, internationalPhone: n, normalizedPhone: n });
    else Object.assign(bizUnset, { phone: 1, internationalPhone: 1, normalizedPhone: 1 });
  }
  if (body.website !== undefined) {
    const d = websiteDomain(body.website);
    if (body.website) Object.assign(bizSet, { website: body.website, ...(d ? { websiteDomain: d } : {}) });
    else Object.assign(bizUnset, { website: 1, websiteDomain: 1 });
  }
  if (Object.keys(bizSet).length || Object.keys(bizUnset).length) {
    await Business.updateOne({ _id: lead.business }, { ...(Object.keys(bizSet).length ? { $set: bizSet } : {}), ...(Object.keys(bizUnset).length ? { $unset: bizUnset } : {}) });
    if (body.email !== undefined || body.phone !== undefined) {
      await Contact.updateOne(
        { lead: lead._id, isPrimary: true },
        {
          $set: {
            ...(body.email !== undefined ? { email: body.email || undefined, normalizedEmail: normalizeEmail(body.email) } : {}),
            ...(body.phone !== undefined ? { phone: body.phone || undefined, normalizedPhone: normalizePhone(body.phone) } : {}),
          },
        },
      );
    }
    await syncLeadFromBusiness(lead.business);
    await logActivity({ lead: lead._id, type: "LEAD_UPDATED", title: "Contact details updated", user: user.id });
  }
  return { ok: true };
});

export const DELETE = authed<{ id: string }>({ feature: "leads" }, async ({ req, user, params }) => {
  const lead = await visibleLead(user, params.id);
  await Lead.deleteOne({ _id: lead._id });
  await Promise.all([Contact.deleteMany({ lead: lead._id }), FollowUp.deleteMany({ lead: lead._id }), Activity.deleteMany({ lead: lead._id })]);
  await audit(req, user.id, "lead.delete", "lead", params.id, { name: lead.name });
  return { ok: true };
});
