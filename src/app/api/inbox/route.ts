import { Types } from "mongoose";
import { INBOX_FOLDERS } from "@/lib/schemas";
import { authed } from "@/server/lib/api";
import { accountFilter } from "@/server/lib/accounts";
import { inboxScope } from "@/server/lib/inbox-scope";
import { requestOwnerFilter } from "@/server/lib/scope";
import { CampaignMessage, EmailAccount, InboxMessage, Lead, MailDraft } from "@/server/models";
import { htmlToText } from "@/server/services/template.service";

const PAGE = 30;
type Folder = (typeof INBOX_FOLDERS)[number];

const rx = (q: string) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

/**
 * The Inbox folders: Inbox, Starred, Drafts (the user's own), Sent (everything sent by email to the user's leads)
 * and Trash. Received mail: lead replies are seen by the lead's owner (a Company Admin sees the company's), other
 * mail by everyone who can use the mailbox it arrived in.
 */
export const GET = authed({ feature: "email" }, async ({ req, user }) => {
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const folder: Folder = (INBOX_FOLDERS as readonly string[]).includes(sp.get("folder") ?? "") ? (sp.get("folder") as Folder) : "inbox";
  const owners = await requestOwnerFilter(user, req);
  const scope = await inboxScope(user, req);
  const account = sp.get("account");
  const accountId = account && Types.ObjectId.isValid(account) ? new Types.ObjectId(account) : null;
  const q = sp.get("q")?.trim().slice(0, 100);

  const byAccount = accountId ? { emailAccount: accountId } : {};
  const [unread, starred, trash, drafts] = await Promise.all([
    InboxMessage.countDocuments({ ...scope, ...byAccount, deletedAt: null, readAt: null }),
    InboxMessage.countDocuments({ ...scope, ...byAccount, deletedAt: null, starredAt: { $ne: null } }),
    InboxMessage.countDocuments({ ...scope, ...byAccount, deletedAt: { $ne: null }, purgedAt: null }),
    MailDraft.countDocuments({ owner: user.id }),
  ]);

  let items: Record<string, unknown>[] = [];
  let total = 0;

  if (folder === "drafts") {
    const filter: Record<string, unknown> = { owner: user.id };
    if (q) filter.$or = [{ to: rx(q) }, { subject: rx(q) }, { snippet: rx(q) }];
    const [rows, count] = await Promise.all([
      MailDraft.find(filter).select("to subject snippet updatedAt mode").sort({ updatedAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).lean(),
      MailDraft.countDocuments(filter),
    ]);
    total = count;
    items = rows.map((r) => ({
      id: String(r._id),
      kind: "draft",
      leadId: null,
      leadName: null,
      account: null,
      name: r.to?.length ? r.to.join(", ") : "(no recipients)",
      email: r.to?.[0] ?? "",
      subject: r.subject ?? "",
      snippet: r.snippet ?? "",
      at: r.updatedAt,
      read: true,
      starred: false,
      campaign: false,
      attachments: 0,
    }));
  } else if (folder === "sent") {
    const filter: Record<string, unknown> = { ...owners, ...byAccount, channel: "EMAIL", sentAt: { $ne: null }, hiddenAt: null };
    if (q) filter.$or = [{ to: rx(q) }, { recipients: rx(q) }, { subject: rx(q) }];
    const [rows, count] = await Promise.all([
      CampaignMessage.find(filter)
        .select("lead emailAccount to recipients cc subject text html sentAt campaign attachments")
        .sort({ sentAt: -1 })
        .skip((page - 1) * PAGE)
        .limit(PAGE)
        .lean(),
      CampaignMessage.countDocuments(filter),
    ]);
    const leads = await leadNames(rows.map((r) => r.lead));
    const accounts = await accountEmails(rows.map((r) => r.emailAccount));
    total = count;
    items = rows.map((r) => ({
      id: String(r._id),
      kind: "out",
      leadId: String(r.lead),
      leadName: leads.get(String(r.lead)) ?? null,
      account: accounts.get(String(r.emailAccount)) ?? null,
      name: (r.recipients?.length ? r.recipients : [r.to]).filter(Boolean).join(", "),
      email: r.to ?? "",
      subject: r.subject ?? "",
      snippet: (r.text || (r.html ? htmlToText(r.html.slice(0, 20_000)) : "")).replace(/\s+/g, " ").trim().slice(0, 200),
      at: r.sentAt,
      read: true,
      starred: false,
      campaign: Boolean(r.campaign),
      attachments: (r.attachments ?? []).length,
    }));
  } else {
    const filter: Record<string, unknown> = { ...scope, ...byAccount };
    if (folder === "trash") Object.assign(filter, { deletedAt: { $ne: null }, purgedAt: null });
    else filter.deletedAt = null;
    if (folder === "starred") filter.starredAt = { $ne: null };
    if (sp.get("unread") === "1") filter.readAt = null;
    // The scope is an $or already: the search goes alongside it.
    if (q) filter.$and = [{ $or: [{ fromEmail: rx(q) }, { fromName: rx(q) }, { subject: rx(q) }, { snippet: rx(q) }] }];
    const [rows, count] = await Promise.all([
      InboxMessage.find(filter)
        .select("lead emailAccount fromEmail fromName subject snippet receivedAt readAt starredAt attachments")
        .sort({ receivedAt: -1 })
        .skip((page - 1) * PAGE)
        .limit(PAGE)
        .lean(),
      InboxMessage.countDocuments(filter),
    ]);
    const leads = await leadNames(rows.map((r) => r.lead));
    const accounts = await accountEmails(rows.map((r) => r.emailAccount));
    total = count;
    items = rows.map((r) => ({
      id: String(r._id),
      kind: "in",
      leadId: r.lead ? String(r.lead) : null,
      leadName: leads.get(String(r.lead)) ?? null,
      account: accounts.get(String(r.emailAccount)) ?? null,
      name: r.fromName || leads.get(String(r.lead)) || r.fromEmail,
      email: r.fromEmail,
      subject: r.subject ?? "",
      snippet: r.snippet ?? "",
      at: r.receivedAt,
      read: Boolean(r.readAt),
      starred: Boolean(r.starredAt),
      campaign: false,
      attachments: (r.attachments ?? []).length,
    }));
  }

  // Mailboxes this user can send from / read replies from, with their sync status.
  const mailboxes = await EmailAccount.find({ ...(await accountFilter(user)), active: true }).select("email type displayName replyTo status lastError dailyLimit inbox").sort({ createdAt: 1 }).lean();

  return {
    folder,
    items,
    total,
    page,
    pageSize: PAGE,
    counts: { unread, starred, trash, drafts },
    // Kept for the sidebar badge and older clients.
    unread,
    mailboxes: mailboxes.map((m) => ({
      id: String(m._id),
      email: m.email,
      type: m.type,
      displayName: m.displayName ?? null,
      replyTo: m.replyTo ?? null,
      connected: m.status !== "ERROR",
      sendError: m.lastError ?? null,
      dailyLimit: m.dailyLimit ?? null,
      enabled: m.inbox?.enabled !== false,
      scope: m.inbox?.scope === "LEADS" ? "LEADS" : "ALL",
      lastSyncAt: m.inbox?.lastSyncAt ?? null,
      error: m.inbox?.error ?? null,
    })),
  };
});

async function leadNames(ids: unknown[]) {
  const rows = await Lead.find({ _id: { $in: ids } }).select("name").lean();
  return new Map(rows.map((l) => [String(l._id), l.name]));
}

async function accountEmails(ids: unknown[]) {
  const rows = await EmailAccount.find({ _id: { $in: ids } }).select("email").lean();
  return new Map(rows.map((a) => [String(a._id), a.email]));
}
