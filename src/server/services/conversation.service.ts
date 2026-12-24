import { Types } from "mongoose";
import type { LeadStatus, WaInboxView, WaMessageType } from "@/lib/constants";
import { isAdmin, isSuperAdmin, type SessionUser } from "../lib/auth";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { escapeRegex, normalizePhone } from "../lib/normalize";
import { templateFilter } from "../lib/scope";
import { parseInbound, windowState, type InboundWebhookMessage, type MediaKind, nextStatus } from "../lib/whatsapp-rules";
import { CampaignMessage, Contact, Lead, Template, User, WaConversation, WaMessage, WaNumberAssignment, WhatsappAccount } from "../models";
import { logActivity } from "./activity.service";
import { changeLeadStatus } from "./lead.service";
import { notify } from "./notification.service";
import { releaseQuota, reserveQuota } from "./quota.service";
import { publish } from "./realtime.service";
import { leadVars, render } from "./template.service";
import {
  markWhatsappRead,
  renderTemplateBody,
  sendWhatsappMedia,
  sendWhatsappTemplate,
  sendWhatsappText,
  uploadWhatsappMedia,
} from "./whatsapp.service";

/**
 * WhatsApp chats ("conversations") and their messages.
 *
 * Ownership rules:
 * - A chat lives on exactly one business number (the one the customer wrote to or we first wrote from).
 *   Every reply in it goes out from that number: the sender is never chosen by hand, so it can't be the wrong one.
 * - A number can be shared by several employees (WaNumberAssignment). A chat belongs to one employee (`assignedUser`):
 *   the lead's owner. A customer who matches no lead lands in the company's unassigned inbox for the Company Admin.
 *   Reassigning a lead moves its chats; the history stays with the chat. Chats are never handed out at random.
 * - Employees see only their own chats. Company Admins see all of their company's chats; the Super Admin sees all.
 * - An employee moved to another number keeps their existing chats, which keep replying from the chat's own number.
 */

type Id = string | Types.ObjectId;
const oid = (id: Id) => (typeof id === "string" ? new Types.ObjectId(id) : id);

type AccountLike = { _id: Types.ObjectId; company?: Types.ObjectId | null; createdBy?: Types.ObjectId | null; phoneNumberId: string };

/** The company a number belongs to (older numbers have no `company` yet: use whoever added it). */
export async function companyOfAccount(a: { _id?: Types.ObjectId; company?: unknown; createdBy?: unknown }): Promise<Types.ObjectId | null> {
  if (a.company) return a.company as Types.ObjectId;
  if (!a.createdBy) return null;
  const u = await User.findById(a.createdBy).select("company").lean();
  if (u?.company && a._id) await WhatsappAccount.updateOne({ _id: a._id }, { $set: { company: u.company } });
  return (u?.company as Types.ObjectId) ?? null;
}

// ─── Scope ────────────────────────────────────────────────────────────────

/** Mongo filter for the chats this user may see. */
export async function conversationScope(user: SessionUser): Promise<Record<string, unknown>> {
  if (isSuperAdmin(user)) return {};
  if (isAdmin(user)) return { company: oid(user.company!) };
  return { company: user.company ? oid(user.company) : null, assignedUser: oid(user.id) };
}

/** Loads a chat the user may see, or 404s (never 403, so ids aren't confirmed). */
export async function visibleConversation(user: SessionUser, id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Conversation not found");
  const c = await WaConversation.findOne({ _id: id, ...(await conversationScope(user)) }).lean();
  if (!c) throw notFound("Conversation not found");
  return c;
}

/** Admins and the chat's employee may reply. */
export function canReply(user: SessionUser, c: { assignedUser?: unknown }) {
  if (isAdmin(user)) return true;
  return !!c.assignedUser && String(c.assignedUser) === user.id;
}

/** Who gets live updates for a chat: its employee and the company's admins (the Super Admin gets all). */
async function publishChat(c: { _id: unknown; company?: unknown; assignedUser?: unknown }, kind: "message" | "conversation", extra: unknown[] = []) {
  const users = [...new Set([c.assignedUser, ...extra].filter(Boolean).map(String).concat(await companyAdminIds(c.company)))];
  await publish({ company: c.company ? String(c.company) : null, users, kind, conversationId: String(c._id) });
}

// ─── Lookup / upsert ──────────────────────────────────────────────────────

/** The company's lead for this phone number: prefer one owned by `preferOwners` (the number's employees), then the most recently active one. */
async function findLeadByPhone(company: Types.ObjectId | null, phone: string, preferOwners: Types.ObjectId[] = []) {
  const contacts = await Contact.find({ normalizedPhone: phone }).select("_id lead").lean();
  if (!contacts.length) return null;
  const members = company ? await User.find({ company }).distinct("_id") : [];
  const leads = await Lead.find({ _id: { $in: contacts.map((c) => c.lead) }, ...(company ? { owner: { $in: members } } : {}) })
    .select("_id owner")
    .sort({ lastActivityAt: -1, updatedAt: -1 })
    .lean();
  if (!leads.length) return null;
  const preferred = new Set(preferOwners.map(String));
  const lead = leads.find((l) => preferred.has(String(l.owner))) || leads[0];
  const contact = contacts.find((c) => String(c.lead) === String(lead._id));
  return { lead: lead._id, owner: (lead.owner as Types.ObjectId) ?? null, contact: contact?._id ?? null };
}

/** Finds or creates the chat for this customer on this number. */
export async function ensureConversation(input: {
  account: AccountLike;
  waId: string;
  lead?: Id | null;
  contact?: Id | null;
  profileName?: string;
}) {
  const { account, waId } = input;
  const existing = await WaConversation.findOne({ whatsappAccount: account._id, waId }).lean();
  if (existing) {
    const set: Record<string, unknown> = {};
    if (!existing.lead && input.lead) {
      set.lead = oid(input.lead);
      if (input.contact) set.contact = oid(input.contact);
      if (!existing.assignedUser) {
        const l = await Lead.findById(input.lead).select("owner").lean();
        if (l?.owner) set.assignedUser = l.owner;
      }
    }
    if (input.profileName && input.profileName !== existing.profileName) set.profileName = input.profileName;
    if (Object.keys(set).length) await WaConversation.updateOne({ _id: existing._id }, { $set: set });
    return { ...existing, ...set } as typeof existing;
  }

  const company = await companyOfAccount(account);
  let lead = input.lead ? oid(input.lead) : null;
  let contact = input.contact ? oid(input.contact) : null;
  let owner: Types.ObjectId | null = null;
  if (lead) {
    owner = ((await Lead.findById(lead).select("owner").lean())?.owner as Types.ObjectId) ?? null;
  } else {
    const onNumber = (await WaNumberAssignment.find({ whatsappAccount: account._id, active: true }).distinct("user")) as Types.ObjectId[];
    const found = await findLeadByPhone(company, waId, onNumber);
    if (found) ({ lead, contact, owner } = found);
  }
  try {
    const created = await WaConversation.create({
      company,
      whatsappAccount: account._id,
      phoneNumberId: account.phoneNumberId,
      waId,
      profileName: input.profileName,
      lead,
      contact,
      // The lead's owner; no lead = the company's unassigned inbox (never a random employee).
      assignedUser: owner ?? null,
    });
    return created.toObject();
  } catch (e) {
    // Two webhooks racing on the first message: the other one created it.
    if ((e as { code?: number }).code === 11000) return (await WaConversation.findOne({ whatsappAccount: account._id, waId }).lean())!;
    throw e;
  }
}

const touch = (preview: string, direction: "IN" | "OUT", at: Date) => ({
  lastMessageAt: at,
  lastMessagePreview: preview.slice(0, 200),
  lastDirection: direction,
});

// ─── Inbound (webhook) ────────────────────────────────────────────────────

/** Stores a customer's message in its chat. Returns false for duplicates (Meta re-delivers webhooks). */
export async function recordInbound(account: AccountLike, m: InboundWebhookMessage, profileName?: string) {
  const waId = normalizePhone(`+${m.from}`);
  if (!waId) return false;
  if (await WaMessage.exists({ providerMessageId: m.id })) return false;
  const parsed = parseInbound(m);
  const at = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
  const conv = await ensureConversation({ account, waId, profileName });

  try {
    await WaMessage.create({
      conversation: conv._id,
      company: conv.company,
      direction: "IN",
      type: parsed.type,
      text: parsed.text,
      media: parsed.media,
      location: parsed.location,
      reaction: parsed.reaction,
      contextId: parsed.contextId,
      providerMessageId: m.id,
      status: "RECEIVED",
      at,
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return false;
    throw e;
  }

  // Reactions don't bump the chat or count as unread; everything else does and reopens archived chats.
  if (parsed.type !== "reaction") {
    await WaConversation.updateOne(
      { _id: conv._id },
      {
        $set: { ...touch(parsed.preview, "IN", at), lastInboundAt: at, status: "OPEN" },
        $unset: { archivedAt: 1 },
        $inc: { unreadCount: 1 },
      },
    );
    // Customer-initiated contact is a record of consent to receive replies on WhatsApp.
    if (conv.contact) {
      await Contact.updateOne({ _id: conv.contact, whatsappOptInAt: null }, { $set: { whatsappOptInAt: at, whatsappOptInSource: "CUSTOMER_MESSAGE" } });
    }
    const who = conv.profileName ?? profileName ?? waId;
    const recipients = conv.assignedUser ? [String(conv.assignedUser)] : await companyAdminIds(conv.company);
    await notify(recipients, {
      type: "WHATSAPP_MESSAGE",
      title: `WhatsApp from ${who}`,
      body: parsed.preview.slice(0, 140),
      link: `/whatsapp-inbox?c=${conv._id}`,
      key: `wa:${conv._id}`,
    });
  }
  await publishChat(conv, "message");
  return true;
}

async function companyAdminIds(company: unknown) {
  if (!company) return [];
  return (await User.find({ company, role: "COMPANY_ADMIN", active: true }).select("_id").lean()).map((u) => String(u._id));
}

/** Applies a sent/delivered/read/failed webhook status to the chat message. */
export async function applyStatus(s: { id: string; status: string; timestamp?: string; errors?: { message?: string; title?: string; error_data?: { details?: string } }[] }) {
  const msg = await WaMessage.findOne({ providerMessageId: s.id, direction: "OUT" }).select("status conversation company").lean();
  if (!msg) return;
  const next = nextStatus(msg.status, s.status);
  if (!next) return;
  const at = s.timestamp ? new Date(Number(s.timestamp) * 1000) : new Date();
  const set: Record<string, unknown> = { status: next };
  if (next === "SENT") set.sentAt = at;
  if (next === "DELIVERED") set.deliveredAt = at;
  if (next === "READ") set.readAt = at;
  if (next === "FAILED") {
    set.failedAt = at;
    set.error = s.errors?.[0]?.error_data?.details ?? s.errors?.[0]?.message ?? s.errors?.[0]?.title ?? "Delivery failed";
  }
  await WaMessage.updateOne({ _id: msg._id }, { $set: set });
  const chat = await WaConversation.findById(msg.conversation).select("_id company assignedUser").lean();
  if (chat) await publishChat(chat, "message");
}

// ─── Outbound ─────────────────────────────────────────────────────────────

type OutboundRecord = {
  type: WaMessageType;
  text?: string;
  media?: { id: string; mimeType?: string; filename?: string; caption?: string };
  template?: { name: string; language: string };
  contextId?: string;
  providerMessageId?: string;
  status?: "PENDING" | "SENT" | "FAILED";
  error?: string;
  sentBy?: Id | null;
  campaignMessage?: Id | null;
  auto?: boolean;
};

/** Mirrors a message we sent (campaign, direct send or inbox reply) into its chat. */
export async function recordOutbound(conv: { _id: Types.ObjectId; company?: Types.ObjectId | null; assignedUser?: Types.ObjectId | null }, r: OutboundRecord) {
  const at = new Date();
  const preview = r.type === "template" ? (r.text ?? `Template: ${r.template?.name}`) : r.media ? (r.media.caption || r.media.filename || `[${r.type}]`) : (r.text ?? "");
  const doc = await WaMessage.create({
    conversation: conv._id,
    company: conv.company ?? null,
    direction: "OUT",
    type: r.type,
    text: r.text,
    media: r.media,
    template: r.template,
    contextId: r.contextId,
    providerMessageId: r.providerMessageId,
    status: r.status ?? "SENT",
    error: r.error,
    sentAt: r.status === "FAILED" ? undefined : at,
    failedAt: r.status === "FAILED" ? at : undefined,
    at,
    sentBy: r.sentBy ?? undefined,
    campaignMessage: r.campaignMessage ?? undefined,
    auto: r.auto,
  });
  if (r.status !== "FAILED") {
    await WaConversation.updateOne({ _id: conv._id }, { $set: { ...touch(preview, "OUT", at), status: "OPEN" }, $unset: { archivedAt: 1 } });
  }
  await publishChat(conv, "message");
  return doc;
}

/** Called by the worker after a campaign / direct WhatsApp send succeeds. Never throws. */
export async function mirrorSentCampaignMessage(input: {
  accountId: Id;
  to: string;
  leadId: Id;
  contactId?: Id | null;
  providerMessageId: string;
  campaignMessageId: Id;
  sentBy?: Id | null;
  type: "template" | "text";
  text?: string;
  template?: { name: string; language: string };
}) {
  try {
    const account = await WhatsappAccount.findById(input.accountId).select("_id company createdBy phoneNumberId").lean();
    if (!account) return;
    const conv = await ensureConversation({ account: account as AccountLike, waId: input.to, lead: input.leadId, contact: input.contactId });
    await recordOutbound(conv, {
      type: input.type,
      text: input.text,
      template: input.template,
      providerMessageId: input.providerMessageId,
      sentBy: input.sentBy,
      campaignMessage: input.campaignMessageId,
    });
  } catch (e) {
    console.error("[conversation] mirror failed", (e as Error).message);
  }
}

/** Opt-outs apply company-wide to this phone number. */
export async function isOptedOut(company: Types.ObjectId | null | undefined, phone: string) {
  const contacts = await Contact.find({ normalizedPhone: phone, whatsappOptOut: true }).select("lead").lean();
  if (!contacts.length) return false;
  if (!company) return true;
  const members = await User.find({ company }).distinct("_id");
  return !!(await Lead.exists({ _id: { $in: contacts.map((c) => c.lead) }, owner: { $in: members } }));
}

export type InboxSendInput =
  | { type: "text"; text: string; replyTo?: string }
  | { type: "template"; templateId: string }
  | { type: "note"; text: string }
  | { type: "media"; file: File; caption?: string; replyTo?: string; kind: MediaKind };

/**
 * Sends a message from the inbox. Always from the chat's own number.
 * Free text and attachments need the 24-hour window; templates are always allowed (and count against the daily cap).
 */
export async function sendFromConversation(user: SessionUser, conversationId: string, input: InboxSendInput) {
  const conv = await visibleConversation(user, conversationId);

  if (input.type === "note") {
    // Internal notes are visible to staff only and never sent to the customer.
    const note = await WaMessage.create({ conversation: conv._id, company: conv.company, direction: "NOTE", type: "note", text: input.text, status: "SENT", at: new Date(), sentBy: user.id });
    await publishChat(conv, "message");
    return { id: String(note._id) };
  }

  if (!canReply(user, conv)) throw forbidden("This chat is assigned to another employee. Ask an admin to reassign it.");
  const account = await WhatsappAccount.findById(conv.whatsappAccount).select("_id active dailyLimit name").lean();
  if (!account) throw badRequest("This chat's WhatsApp number was removed");
  if (!account.active) throw badRequest("This chat's WhatsApp number is switched off. Turn it on under WhatsApp Settings.");
  if (await isOptedOut(conv.company, conv.waId)) throw badRequest("This customer opted out of WhatsApp messages (replied STOP). They must message you again (START) before you can reply.");

  const lead = conv.lead ? await Lead.findById(conv.lead).lean() : null;
  if (lead?.status === "DO_NOT_CONTACT") throw badRequest("This lead is marked do-not-contact");
  const accountId = String(account._id);
  const win = windowState(conv.lastInboundAt);

  let result: { providerMessageId: string };
  let record: OutboundRecord;
  if (input.type === "template") {
    const t = await Template.findOne({ _id: input.templateId, ...templateFilter(user) }).lean();
    if (!t || t.channel !== "WHATSAPP" || t.waStatus !== "APPROVED" || !t.waName || !t.waLanguage) throw badRequest("Pick a Meta-approved WhatsApp template");
    const owner = lead?.owner ? await User.findById(lead.owner).select("name").lean() : null;
    const vars = leadVars({
      lead: lead ?? { name: conv.profileName ?? "" },
      contactName: conv.profileName,
      sender: { name: account.name },
      employeeName: owner?.name ?? user.name,
    });
    const params = (t.bodyParams ?? []).map((p) => render(p, vars));
    if ((await reserveQuota("wa", accountId, account.dailyLimit, 1)) === 0) {
      throw badRequest(`This number reached its daily limit of ${account.dailyLimit} business-initiated messages. Try again tomorrow.`);
    }
    try {
      result = await sendWhatsappTemplate(accountId, conv.waId, { name: t.waName, language: t.waLanguage, bodyParams: params });
    } catch (e) {
      await releaseQuota("wa", accountId, 1);
      throw e;
    }
    record = { type: "template", template: { name: t.waName, language: t.waLanguage }, text: renderTemplateBody(t.waComponents, params) ?? `Template: ${t.name}` };
  } else {
    if (!win.open) throw badRequest("The 24-hour window is closed: the customer hasn't messaged in the last 24 hours. Send an approved template instead.");
    if (input.type === "text") {
      result = await sendWhatsappText(accountId, conv.waId, input.text, input.replyTo);
      record = { type: "text", text: input.text, contextId: input.replyTo };
    } else {
      const mediaId = await uploadWhatsappMedia(accountId, input.file, input.file.name || "file");
      result = await sendWhatsappMedia(accountId, conv.waId, { kind: input.kind, mediaId, caption: input.caption, filename: input.file.name, replyTo: input.replyTo });
      record = {
        type: input.kind,
        text: input.caption,
        media: { id: mediaId, mimeType: input.file.type, filename: input.file.name, caption: input.caption },
        contextId: input.replyTo,
      };
    }
  }

  // Keep the CRM's message log, analytics and lead timeline in step (they need a lead).
  let campaignMessage: Types.ObjectId | undefined;
  if (lead) {
    const cm = await CampaignMessage.create({
      kind: "DIRECT",
      channel: "WHATSAPP",
      lead: lead._id,
      contact: conv.contact ?? undefined,
      whatsappAccount: account._id,
      template: input.type === "template" ? input.templateId : undefined,
      text: record.text,
      to: conv.waId,
      status: "SENT",
      attempts: 1,
      sentAt: new Date(),
      providerMessageId: result.providerMessageId,
      createdBy: user.id,
      owner: lead.owner,
    });
    campaignMessage = cm._id;
    await Lead.updateOne({ _id: lead._id }, { $set: { lastContactedAt: new Date() } });
    await logActivity({ lead: lead._id, type: "WHATSAPP_SENT", description: `${(record.text ?? record.media?.filename ?? "").slice(0, 140)} → ${conv.waId}`, channel: "WHATSAPP", message: cm._id, user: user.id });
    if (lead.status === "NEW") await changeLeadStatus(String(lead._id), "CONTACTED", user.id, "Replied on WhatsApp");
  }

  const msg = await recordOutbound(conv, { ...record, providerMessageId: result.providerMessageId, sentBy: user.id, campaignMessage });
  return { id: String(msg._id) };
}

// ─── Chat actions ─────────────────────────────────────────────────────────

export async function markConversationRead(user: SessionUser, conversationId: string) {
  const conv = await visibleConversation(user, conversationId);
  if (!conv.unreadCount) return;
  await WaConversation.updateOne({ _id: conv._id }, { $set: { unreadCount: 0 } });
  // Blue ticks only when the person handling the chat opens it, not when an admin looks in.
  if (canReply(user, conv) && (!isAdmin(user) || String(conv.assignedUser ?? "") === user.id || !conv.assignedUser)) {
    const last = await WaMessage.findOne({ conversation: conv._id, direction: "IN" }).sort({ at: -1 }).select("providerMessageId").lean();
    if (last?.providerMessageId) await markWhatsappRead(String(conv.whatsappAccount), last.providerMessageId);
  }
  await publishChat(conv, "conversation");
}

export async function setArchived(user: SessionUser, conversationId: string, archived: boolean) {
  const conv = await visibleConversation(user, conversationId);
  if (!canReply(user, conv)) throw forbidden("Only the assigned employee or an admin can archive this chat");
  await WaConversation.updateOne({ _id: conv._id }, archived ? { $set: { status: "ARCHIVED", archivedAt: new Date() } } : { $set: { status: "OPEN" }, $unset: { archivedAt: 1 } });
  await publishChat(conv, "conversation");
}

/** Assigns a chat (admins only): to anyone active in the chat's company, or back to the unassigned inbox. Returns the previous employee. */
export async function assignConversation(user: SessionUser, conversationId: string, userId: string | null) {
  if (!isAdmin(user)) throw forbidden("Only an admin can reassign chats");
  const conv = await visibleConversation(user, conversationId);
  if (userId) {
    if (!Types.ObjectId.isValid(userId)) throw badRequest("Pick an employee");
    const target = await User.findOne({ _id: userId, active: true, role: { $ne: "SUPER_ADMIN" }, ...(conv.company ? { company: conv.company } : {}) }).select("_id name").lean();
    if (!target) throw badRequest("Pick an active employee from this company");
  }
  await WaConversation.updateOne({ _id: conv._id }, { $set: { assignedUser: userId ? oid(userId) : null } });
  const previous = conv.assignedUser ? String(conv.assignedUser) : null;
  if (userId && userId !== user.id) {
    await notify([userId], {
      type: "CONVERSATION_ASSIGNED",
      title: `WhatsApp chat assigned to you`,
      body: `${conv.profileName ?? conv.waId} — by ${user.name}`,
      link: `/whatsapp-inbox?c=${conv._id}`,
    });
  }
  // Both the old and the new employee refresh (the old one loses it from their list).
  await publishChat({ ...conv, assignedUser: userId }, "conversation", [previous]);
  return { previous };
}

/** When leads change owner, their chats follow (history is kept on the chat). */
export async function moveConversationsWithLeads(leadIds: Id[], newOwner: Id) {
  if (!leadIds.length) return;
  await WaConversation.updateMany({ lead: { $in: leadIds.map(oid) } }, { $set: { assignedUser: oid(newOwner) } });
}

// ─── Listing ──────────────────────────────────────────────────────────────

export type ConversationQuery = {
  view: WaInboxView;
  q?: string;
  /** Also search message text. */
  inMessages?: boolean;
  employee?: string;
  account?: string;
  leadStatus?: LeadStatus;
  from?: Date;
  to?: Date;
  page: number;
  pageSize: number;
};

export async function listConversations(user: SessionUser, query: ConversationQuery) {
  const scope = await conversationScope(user);
  const and: Record<string, unknown>[] = [scope];
  const view: Record<WaInboxView, Record<string, unknown>> = {
    all: { status: "OPEN" },
    unread: { status: "OPEN", unreadCount: { $gt: 0 } },
    mine: { status: "OPEN", assignedUser: oid(user.id) },
    unassigned: { status: "OPEN", assignedUser: null },
    archived: { status: "ARCHIVED" },
  };
  and.push(view[query.view]);

  if (query.employee && Types.ObjectId.isValid(query.employee) && isAdmin(user)) and.push({ assignedUser: oid(query.employee) });
  if (query.account && Types.ObjectId.isValid(query.account)) and.push({ whatsappAccount: oid(query.account) });
  if (query.from || query.to) {
    and.push({ lastMessageAt: { ...(query.from ? { $gte: query.from } : {}), ...(query.to ? { $lte: query.to } : {}) } });
  }
  if (query.leadStatus) {
    const ids = await Lead.find({ status: query.leadStatus, ...(isSuperAdmin(user) ? {} : { owner: { $in: user.memberIds.map(oid) } }) }).distinct("_id");
    and.push({ lead: { $in: ids } });
  }
  const q = query.q?.trim();
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    const digits = q.replace(/[^\d]/g, "");
    const or: Record<string, unknown>[] = [{ profileName: rx }];
    if (digits.length >= 3) or.push({ waId: new RegExp(escapeRegex(digits)) });
    const leadIds = await Lead.find({ name: rx, ...(isSuperAdmin(user) ? {} : { owner: { $in: user.memberIds.map(oid) } }) }).limit(500).distinct("_id");
    if (leadIds.length) or.push({ lead: { $in: leadIds } });
    if (query.inMessages) {
      const convIds = await WaMessage.find({ text: rx, ...(isSuperAdmin(user) ? {} : { company: user.company ? oid(user.company) : null }) })
        .sort({ at: -1 })
        .limit(1000)
        .distinct("conversation");
      if (convIds.length) or.push({ _id: { $in: convIds } });
    }
    and.push({ $or: or });
  }

  const filter = { $and: and };
  const [items, total, unread] = await Promise.all([
    WaConversation.find(filter)
      .sort({ lastMessageAt: -1, _id: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate("lead", "name status")
      .populate("assignedUser", "name")
      .populate("whatsappAccount", "name displayPhone")
      .lean(),
    WaConversation.countDocuments(filter),
    WaConversation.countDocuments({ $and: [scope, { status: "OPEN", unreadCount: { $gt: 0 } }] }),
  ]);
  return {
    items: items.map((c) => ({ ...shapeConversation(c), canReply: canReply(user, c) })),
    total,
    unread,
    page: query.page,
    pageSize: query.pageSize,
  };
}

type Populated = { _id: unknown; name?: string; status?: string; displayPhone?: string };
export function shapeConversation(c: Record<string, unknown> & { _id: Types.ObjectId }) {
  const lead = c.lead as Populated | null;
  const assignee = c.assignedUser as Populated | null;
  const account = c.whatsappAccount as Populated | null;
  const win = windowState(c.lastInboundAt as Date | undefined);
  return {
    id: String(c._id),
    waId: c.waId as string,
    profileName: (c.profileName as string) ?? null,
    name: lead?.name ?? (c.profileName as string) ?? (c.waId as string),
    lead: lead?._id ? { id: String(lead._id), name: lead.name ?? "", status: lead.status ?? "NEW" } : null,
    assignee: assignee?._id ? { id: String(assignee._id), name: assignee.name ?? "" } : null,
    account: account?._id ? { id: String(account._id), name: account.name ?? "", displayPhone: account.displayPhone ?? null } : null,
    status: c.status as "OPEN" | "ARCHIVED",
    unreadCount: (c.unreadCount as number) ?? 0,
    lastMessageAt: (c.lastMessageAt as Date) ?? null,
    lastMessagePreview: (c.lastMessagePreview as string) ?? "",
    lastDirection: (c.lastDirection as string) ?? null,
    windowOpen: win.open,
    windowExpiresAt: win.expiresAt,
  };
}

/** A chat with a page of its messages (newest last). `before` pages back through older messages. */
export async function conversationDetail(user: SessionUser, id: string, before?: string) {
  const c = await visibleConversation(user, id);
  const full = await WaConversation.findById(c._id).populate("lead", "name status email phone city").populate("assignedUser", "name").populate("whatsappAccount", "name displayPhone").lean();
  const filter: Record<string, unknown> = { conversation: c._id };
  if (before && Types.ObjectId.isValid(before)) {
    const pivot = await WaMessage.findById(before).select("at").lean();
    if (pivot) filter.at = { $lt: pivot.at };
  }
  const PAGE = 60;
  const rows = await WaMessage.find(filter).sort({ at: -1, _id: -1 }).limit(PAGE + 1).populate("sentBy", "name").lean();
  const hasMore = rows.length > PAGE;
  const page = rows.slice(0, PAGE).reverse();
  // Quote previews for replies.
  const ctxIds = [...new Set(page.map((m) => m.contextId).filter(Boolean))] as string[];
  const quoted = ctxIds.length ? await WaMessage.find({ conversation: c._id, providerMessageId: { $in: ctxIds } }).select("providerMessageId text type media.filename direction").lean() : [];
  const quoteBy = new Map(quoted.map((q) => [q.providerMessageId, { text: q.text ?? q.media?.filename ?? `[${q.type}]`, direction: q.direction }]));

  const lead = full!.lead as unknown as { _id: Types.ObjectId; name: string; status: string; email?: string; phone?: string; city?: string } | null;
  const contact = full!.contact ? await Contact.findById(full!.contact).select("whatsappOptOut whatsappOptInAt whatsappOptInSource").lean() : null;
  return {
    conversation: { ...shapeConversation(full as never), canReply: canReply(user, c) },
    lead: lead ? { id: String(lead._id), name: lead.name, status: lead.status, email: lead.email ?? null, phone: lead.phone ?? null, city: lead.city ?? null } : null,
    consent: {
      optedOut: await isOptedOut(c.company, c.waId),
      optInAt: contact?.whatsappOptInAt ?? null,
      optInSource: contact?.whatsappOptInSource ?? null,
    },
    hasMore,
    messages: page.map((m) => ({
      id: String(m._id),
      direction: m.direction,
      type: m.type,
      text: m.text ?? null,
      media: m.media?.id ? { mimeType: m.media.mimeType ?? null, filename: m.media.filename ?? null, caption: m.media.caption ?? null } : null,
      location: m.location?.latitude != null ? m.location : null,
      reaction: m.reaction ?? null,
      template: m.template?.name ? m.template : null,
      quote: m.contextId ? (quoteBy.get(m.contextId) ?? null) : null,
      providerMessageId: m.providerMessageId ?? null,
      status: m.status,
      error: m.error ?? null,
      at: m.at,
      sentBy: (m.sentBy as unknown as { name?: string } | null)?.name ?? (m.auto ? "Auto-reply" : null),
    })),
  };
}
