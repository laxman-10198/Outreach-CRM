import { Types } from "mongoose";
import type { NextRequest } from "next/server";
import { audit } from "../lib/audit";
import { isSuperAdmin, type SessionUser } from "../lib/auth";
import { badRequest } from "../lib/errors";
import { ownerFilter } from "../lib/scope";
import { roundRobin } from "../lib/whatsapp-rules";
import { Activity, CampaignMessage, Company, FollowUp, InboxMessage, Lead, User } from "../models";
import { moveConversationsWithLeads } from "./conversation.service";
import { notify } from "./notification.service";

/**
 * Lead (re)assignment by a Company Admin (their company) or the Super Admin (within one company at a time).
 * The lead's whole history moves with it: timeline, follow-ups, messages, email replies and WhatsApp chats,
 * so the new owner sees everything and the previous owner no longer does.
 */
export async function assignLeads(
  req: NextRequest | null,
  user: SessionUser,
  input: { ids: string[]; userIds: string[]; mode: "single" | "round_robin" },
) {
  const leads = await Lead.find({ _id: { $in: input.ids }, ...ownerFilter(user) }).select("_id business owner name").lean();
  if (!leads.length) return { assigned: 0, unchanged: 0, skipped: 0 };

  const targetIds = [...new Set(input.mode === "single" ? input.userIds.slice(0, 1) : input.userIds)];
  const targets = await User.find({ _id: { $in: targetIds }, active: true, role: { $ne: "SUPER_ADMIN" } }).select("_id name company").lean();
  if (targets.length !== targetIds.length) throw badRequest("Pick active employees only");
  const companies = new Set(targets.map((t) => String(t.company ?? "")));
  if (companies.size !== 1 || companies.has("")) throw badRequest("Pick employees from one company");
  const companyId = [...companies][0];
  if (!isSuperAdmin(user) && companyId !== user.company) throw badRequest("Pick employees from your company");
  // The Super Admin can't move a lead into another company.
  const ownerCompanies = await User.find({ _id: { $in: [...new Set(leads.map((l) => String(l.owner)))] } }).select("company").lean();
  if (ownerCompanies.some((o) => String(o.company ?? "") !== companyId)) throw badRequest("These leads belong to a different company than the employees you picked");

  const company = await Company.findById(companyId).select("roundRobinLastUser").lean();
  const ordered = targetIds; // keep the order the admin picked
  const { pairs, last } =
    input.mode === "round_robin"
      ? roundRobin(leads, ordered, company?.roundRobinLastUser ? String(company.roundRobinLastUser) : null)
      : { pairs: leads.map((item) => ({ item, userId: ordered[0] })), last: null };

  const names = new Map(targets.map((t) => [String(t._id), t.name]));
  const byTarget = new Map<string, Types.ObjectId[]>();
  let unchanged = 0;
  let skipped = 0;
  for (const { item: lead, userId } of pairs) {
    if (String(lead.owner) === userId) {
      unchanged++;
      continue;
    }
    // One lead per business per user: if they already have this business, keep the lead where it is.
    if (await Lead.exists({ business: lead.business, owner: userId })) {
      skipped++;
      continue;
    }
    const newOwner = new Types.ObjectId(userId);
    const r = await Lead.updateOne({ _id: lead._id, owner: lead.owner }, { $set: { owner: newOwner } });
    if (!r.modifiedCount) {
      skipped++;
      continue;
    }
    await Promise.all([
      Activity.updateMany({ lead: lead._id }, { $set: { owner: newOwner } }),
      FollowUp.updateMany({ lead: lead._id }, { $set: { owner: newOwner } }),
      // Open follow-ups are now the new owner's to do.
      FollowUp.updateMany({ lead: lead._id, status: "PENDING" }, { $set: { assignee: newOwner } }),
      CampaignMessage.updateMany({ lead: lead._id }, { $set: { owner: newOwner } }),
      InboxMessage.updateMany({ lead: lead._id }, { $set: { owner: newOwner } }),
    ]);
    await Activity.create({
      lead: lead._id,
      type: "LEAD_ASSIGNED",
      title: "Lead assigned",
      description: `Assigned to ${names.get(userId)} by ${user.name}`,
      user: user.id,
      owner: newOwner,
    });
    byTarget.set(userId, [...(byTarget.get(userId) ?? []), lead._id]);
  }

  for (const [userId, ids] of byTarget) {
    await moveConversationsWithLeads(ids, userId);
    await notify([userId], {
      type: "LEAD_ASSIGNED",
      title: ids.length === 1 ? "A lead was assigned to you" : `${ids.length} leads were assigned to you`,
      body: ids.length === 1 ? leads.find((l) => String(l._id) === String(ids[0]))?.name : `By ${user.name}`,
      link: ids.length === 1 ? `/leads/${ids[0]}` : "/leads",
    });
  }
  if (input.mode === "round_robin" && last) await Company.updateOne({ _id: companyId }, { $set: { roundRobinLastUser: new Types.ObjectId(last) } });

  const assigned = [...byTarget.values()].reduce((n, ids) => n + ids.length, 0);
  await audit(req, user.id, "leads.assign", "lead", undefined, { count: assigned, mode: input.mode, to: targetIds });
  return { assigned, unchanged, skipped, perUser: Object.fromEntries([...byTarget].map(([id, ids]) => [names.get(id) ?? id, ids.length])) };
}
