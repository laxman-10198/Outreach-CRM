import { assertCanUseAccount, assertCanUseWhatsappNumber } from "../lib/accounts";
import { Types } from "mongoose";
import type { CampaignCreateInput } from "@/lib/schemas";
import type { CampaignStats } from "@/lib/types";
import { Activity, Campaign, CampaignMessage, Contact, EmailAccount, Lead, Template, User, WhatsappAccount } from "../models";
import { overdueInvoice } from "./billing.service";
import type { SessionUser } from "../lib/auth";
import { badRequest, conflict, notFound } from "../lib/errors";
import { ownerFilter, templateFilter } from "../lib/scope";
import { campaignQueue, enqueueCampaignTick, removeJob } from "../queue/queues";
import { buildLeadQuery } from "./lead.service";
import { nextUtcMidnight, releaseQuota, reserveQuota } from "./quota.service";
import { processMessage } from "./sender.service";

const MAX_RECIPIENTS = 10_000;

export async function createCampaign(input: CampaignCreateInput, user: SessionUser) {
  const userId = user.id;
  const template = await Template.findOne({ _id: input.templateId, ...templateFilter(user) }).lean();
  if (!template || template.channel !== input.channel) throw badRequest("Pick a template for this channel");
  if (input.channel === "WHATSAPP" && template.waStatus !== "APPROVED") throw badRequest("Only Meta-approved WhatsApp templates can be used in campaigns");

  if (input.channel === "EMAIL") await assertCanUseAccount(user, EmailAccount, input.accountId);
  else await assertCanUseWhatsappNumber(user, input.accountId);
  const account =
    input.channel === "EMAIL"
      ? await EmailAccount.findById(input.accountId).select("_id active").lean()
      : await WhatsappAccount.findById(input.accountId).select("_id active").lean();
  if (!account?.active) throw badRequest("Pick an active sender account for this channel");

  const leadQuery =
    input.recipients.type === "leads"
      ? { _id: { $in: input.recipients.leadIds.map((id) => new Types.ObjectId(id)) } }
      : buildLeadQuery(input.recipients.filter);
  // Never include do-not-contact leads, and only leads reachable on this channel.
  const reachable = input.channel === "EMAIL" ? { email: { $exists: true, $nin: [null, ""] } } : { phone: { $exists: true, $nin: [null, ""] } };
  // Users can only target their own leads; a Company Admin their company's; the Super Admin anyone's.
  const leads = await Lead.find({ $and: [leadQuery, ownerFilter(user), { status: { $ne: "DO_NOT_CONTACT" } }, reachable] })
    .select("_id owner")
    .limit(MAX_RECIPIENTS + 1)
    .lean();
  if (!leads.length) throw badRequest(`None of the selected leads have ${input.channel === "EMAIL" ? "an email address" : "a phone number"} (or they're marked do-not-contact).`);
  if (leads.length > MAX_RECIPIENTS) throw badRequest(`A campaign can have at most ${MAX_RECIPIENTS.toLocaleString()} recipients`);

  const contacts = await Contact.find({ lead: { $in: leads.map((l) => l._id) }, isPrimary: true }).select("_id lead").lean();
  const contactByLead = new Map(contacts.map((c) => [String(c.lead), c._id]));

  const campaign = await Campaign.create({
    name: input.name,
    channel: input.channel,
    template: template._id,
    emailAccount: input.channel === "EMAIL" ? account._id : undefined,
    whatsappAccount: input.channel === "WHATSAPP" ? account._id : undefined,
    sendingMode: input.sendingMode,
    intervalSeconds: input.intervalSeconds,
    batchSize: input.sendingMode === "BATCH" ? input.batchSize : 1,
    startAt: input.startMode === "scheduled" ? input.startAt : undefined,
    totalRecipients: leads.length,
    createdBy: userId,
  });

  await CampaignMessage.insertMany(
    leads.map((l, i) => ({
      campaign: campaign._id,
      kind: "CAMPAIGN",
      channel: input.channel,
      lead: l._id,
      contact: contactByLead.get(String(l._id)),
      emailAccount: campaign.emailAccount,
      whatsappAccount: campaign.whatsappAccount,
      template: template._id,
      order: i,
      createdBy: userId,
      owner: l.owner,
    })),
    { ordered: false },
  );

  // Timeline entries in bulk (one per lead) without N round trips.
  await Activity.insertMany(
    leads.map((l) => ({
      lead: l._id,
      type: "CAMPAIGN_ADDED",
      title: "Added to campaign",
      description: `${campaign.name} (${input.channel === "EMAIL" ? "Email" : "WhatsApp"})`,
      channel: input.channel,
      campaign: campaign._id,
      user: userId,
      owner: l.owner,
    })),
    { ordered: false },
  );

  if (input.startMode !== "draft") await startCampaign(String(campaign._id));
  return campaign;
}

export async function startCampaign(id: string) {
  const c = await Campaign.findById(id);
  if (!c) throw notFound("Campaign not found");
  if (!["DRAFT", "SCHEDULED"].includes(c.status)) throw conflict(`Campaign is ${c.status.toLowerCase()}`);
  const delay = c.startAt ? c.startAt.getTime() - Date.now() : 0;
  const jobId = await enqueueCampaignTick(id, delay);
  c.status = delay > 0 ? "SCHEDULED" : "RUNNING";
  if (delay <= 0) c.startedAt = new Date();
  c.nextJobId = jobId;
  c.nextRunAt = new Date(Date.now() + Math.max(0, delay));
  await c.save();
  return c;
}

export async function pauseCampaign(id: string) {
  const c = await Campaign.findOneAndUpdate(
    { _id: id, status: { $in: ["RUNNING", "SCHEDULED"] } },
    { $set: { status: "PAUSED", pausedAt: new Date() }, $unset: { nextJobId: 1, nextRunAt: 1 } },
  );
  if (!c) throw conflict("Only running or scheduled campaigns can be paused");
  await removeJob(campaignQueue(), c.nextJobId);
  return c;
}

export async function resumeCampaign(id: string) {
  const c = await Campaign.findOne({ _id: id, status: "PAUSED" });
  if (!c) throw conflict("Only paused campaigns can be resumed");
  const scheduled = c.startAt && !c.startedAt && c.startAt.getTime() > Date.now();
  const delay = scheduled ? c.startAt!.getTime() - Date.now() : 0;
  const jobId = await enqueueCampaignTick(id, delay);
  c.status = scheduled ? "SCHEDULED" : "RUNNING";
  if (!scheduled && !c.startedAt) c.startedAt = new Date();
  c.nextJobId = jobId;
  c.nextRunAt = new Date(Date.now() + delay);
  c.pausedAt = undefined;
  c.lastError = undefined;
  await c.save();
  return c;
}

export async function stopCampaign(id: string) {
  const c = await Campaign.findOneAndUpdate(
    { _id: id, status: { $in: ["RUNNING", "SCHEDULED", "PAUSED", "DRAFT"] } },
    { $set: { status: "STOPPED", stoppedAt: new Date() }, $unset: { nextJobId: 1, nextRunAt: 1 } },
  );
  if (!c) throw conflict("Campaign has already finished");
  await removeJob(campaignQueue(), c.nextJobId);
  await CampaignMessage.updateMany({ campaign: c._id, status: "PENDING" }, { $set: { status: "CANCELLED" } });
  return c;
}

/** Puts failed messages (all, or one) back in the queue. Restarts a finished campaign. */
export async function retryFailed(id: string, messageId?: string) {
  const c = await Campaign.findById(id);
  if (!c) throw notFound("Campaign not found");
  if (c.status === "STOPPED") throw conflict("Stopped campaigns can't be retried");
  const filter: Record<string, unknown> = { campaign: c._id, status: "FAILED" };
  if (messageId) filter._id = messageId;
  const { modifiedCount } = await CampaignMessage.updateMany(filter, { $set: { status: "PENDING", attempts: 0 }, $unset: { error: 1, failedAt: 1 } });
  if (!modifiedCount) return { retried: 0 };
  if (c.status === "COMPLETED") {
    c.status = "RUNNING";
    c.completedAt = undefined;
    c.nextJobId = await enqueueCampaignTick(id, 0);
    c.nextRunAt = new Date();
    await c.save();
  }
  return { retried: modifiedCount };
}

/**
 * One step of a campaign. Sends the next message (or batch), then schedules the
 * following step `intervalSeconds` later. Ticks whose job id isn't the campaign's
 * current `nextJobId` are stale (from before a pause/resume) and are ignored.
 */
export async function runCampaignTick(campaignId: string, jobId: string) {
  const c = await Campaign.findById(campaignId);
  if (!c || c.nextJobId !== jobId) return "stale";
  if (!["RUNNING", "SCHEDULED"].includes(c.status)) return "inactive";

  if (c.status === "SCHEDULED") {
    c.status = "RUNNING";
    c.startedAt = new Date();
  }

  const account =
    c.channel === "EMAIL"
      ? await EmailAccount.findById(c.emailAccount).select("dailyLimit active").lean()
      : await WhatsappAccount.findById(c.whatsappAccount).select("dailyLimit active").lean();
  if (c.channel === "EMAIL") {
    const owner = await User.findById(c.createdBy).select("company").lean();
    const due = await overdueInvoice(owner?.company ? String(owner.company) : null);
    if (due) {
      c.status = "PAUSED";
      c.pausedAt = new Date();
      c.lastError = `Paused: bill ${due.number} is overdue. Email resumes once it is paid (Billing).`;
      c.nextJobId = undefined;
      await c.save();
      return "paused";
    }
  }
  if (!account?.active) {
    c.status = "PAUSED";
    c.pausedAt = new Date();
    c.lastError = "Sender account is disabled or removed — campaign paused";
    c.nextJobId = undefined;
    await c.save();
    return "paused";
  }

  const want = c.sendingMode === "BATCH" ? c.batchSize : 1;
  const kind = c.channel === "EMAIL" ? "email" : "wa";
  const granted = await reserveQuota(kind, String(account._id), account.dailyLimit, want);
  if (granted === 0) {
    // Daily cap reached: wait for tomorrow's allowance rather than exceeding it.
    const at = nextUtcMidnight();
    c.throttledUntil = at;
    c.lastError = `Daily sending limit (${account.dailyLimit}) reached — resuming ${at.toUTCString()}`;
    c.nextJobId = await enqueueCampaignTick(campaignId, at.getTime() - Date.now());
    c.nextRunAt = at;
    await c.save();
    return "throttled";
  }
  c.throttledUntil = undefined;

  const claimed: string[] = [];
  for (let i = 0; i < granted; i++) {
    const m = await CampaignMessage.findOneAndUpdate(
      { campaign: c._id, status: "PENDING" },
      { $set: { status: "PROCESSING", processingAt: new Date() } },
      { sort: { attempts: 1, order: 1 }, new: true },
    )
      .select("_id")
      .lean();
    if (!m) break;
    claimed.push(String(m._id));
  }
  if (claimed.length < granted) await releaseQuota(kind, String(account._id), granted - claimed.length);

  if (!claimed.length) {
    const inFlight = await CampaignMessage.countDocuments({ campaign: c._id, status: "PROCESSING" });
    if (inFlight === 0) {
      c.status = "COMPLETED";
      c.completedAt = new Date();
      c.nextJobId = undefined;
      c.nextRunAt = undefined;
      await c.save();
      return "completed";
    }
  }

  await c.save(); // persist RUNNING before the (slow) sends
  let lastError: string | undefined;
  for (const id of claimed) {
    const outcome = await processMessage(id);
    if (outcome === "skipped" || outcome === "noop") await releaseQuota(kind, String(account._id), 1);
    if (outcome === "failed" || outcome === "retry") {
      lastError = (await CampaignMessage.findById(id).select("error").lean())?.error ?? undefined;
    }
  }

  // Re-read: the campaign may have been paused/stopped while we were sending.
  const fresh = await Campaign.findById(campaignId).select("status nextJobId").lean();
  if (!fresh || fresh.status !== "RUNNING" || fresh.nextJobId !== jobId) return "interrupted";
  const delayMs = c.intervalSeconds * 1000;
  const nextJobId = await enqueueCampaignTick(campaignId, claimed.length ? delayMs : 5000);
  await Campaign.updateOne(
    { _id: campaignId, nextJobId: jobId },
    { $set: { nextJobId, nextRunAt: new Date(Date.now() + delayMs), ...(lastError ? { lastError } : {}) } },
  );
  return "sent";
}

export async function campaignStats(ids: Types.ObjectId[]): Promise<Map<string, CampaignStats>> {
  const empty = (): CampaignStats => ({ total: 0, sent: 0, pending: 0, delivered: 0, read: 0, opened: 0, failed: 0, skipped: 0, cancelled: 0, replies: 0, converted: 0 });
  const out = new Map<string, CampaignStats>(ids.map((id) => [String(id), empty()]));
  if (!ids.length) return out;

  const rows = await CampaignMessage.aggregate<{ _id: Types.ObjectId } & Omit<CampaignStats, "converted">>([
    { $match: { campaign: { $in: ids } } },
    {
      $group: {
        _id: "$campaign",
        total: { $sum: 1 },
        sent: { $sum: { $cond: [{ $ifNull: ["$sentAt", false] }, 1, 0] } },
        pending: { $sum: { $cond: [{ $in: ["$status", ["PENDING", "PROCESSING"]] }, 1, 0] } },
        delivered: { $sum: { $cond: [{ $ifNull: ["$deliveredAt", false] }, 1, 0] } },
        read: { $sum: { $cond: [{ $ifNull: ["$readAt", false] }, 1, 0] } },
        opened: { $sum: { $cond: [{ $or: [{ $ifNull: ["$openedAt", false] }, { $ifNull: ["$readAt", false] }] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] } },
        skipped: { $sum: { $cond: [{ $eq: ["$status", "SKIPPED"] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$status", "CANCELLED"] }, 1, 0] } },
        replies: { $sum: { $cond: [{ $ifNull: ["$repliedAt", false] }, 1, 0] } },
      },
    },
  ]);
  for (const r of rows) Object.assign(out.get(String(r._id))!, { ...r, _id: undefined });

  // Converted = recipients whose lead converted after being messaged by this campaign.
  const conv = await CampaignMessage.aggregate<{ _id: Types.ObjectId; converted: number }>([
    { $match: { campaign: { $in: ids }, sentAt: { $ne: null } } },
    { $lookup: { from: "leads", localField: "lead", foreignField: "_id", as: "l", pipeline: [{ $project: { status: 1, convertedAt: 1 } }] } },
    { $unwind: "$l" },
    { $match: { "l.status": "CONVERTED" } },
    { $match: { $expr: { $gte: ["$l.convertedAt", "$sentAt"] } } },
    { $group: { _id: "$campaign", converted: { $sum: 1 } } },
  ]);
  for (const r of conv) out.get(String(r._id))!.converted = r.converted;
  return out;
}
