import { Types } from "mongoose";
import { authed } from "@/server/lib/api";
import { requestOwnerFilter } from "@/server/lib/scope";
import { EmailAccount, InboxMessage, Lead } from "@/server/models";
import { accountFilter } from "@/server/lib/accounts";

const PAGE = 30;

/** Lead replies the user may see: their own leads' (a Company Admin: the whole company's). */
export const GET = authed({ feature: "email" }, async ({ req, user }) => {
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const filter: Record<string, unknown> = { ...(await requestOwnerFilter(user, req)), deletedAt: null };
  if (sp.get("filter") === "unread") filter.readAt = null;
  const account = sp.get("account");
  if (account && Types.ObjectId.isValid(account)) filter.emailAccount = new Types.ObjectId(account);
  const q = sp.get("q")?.trim().slice(0, 100);
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ fromEmail: rx }, { fromName: rx }, { subject: rx }, { snippet: rx }];
  }

  const [rows, total, unread] = await Promise.all([
    InboxMessage.find(filter)
      .select("lead emailAccount fromEmail fromName subject snippet receivedAt readAt attachments")
      .sort({ receivedAt: -1 })
      .skip((page - 1) * PAGE)
      .limit(PAGE)
      .lean(),
    InboxMessage.countDocuments(filter),
    InboxMessage.countDocuments({ ...(await requestOwnerFilter(user, req)), deletedAt: null, readAt: null }),
  ]);
  const leads = new Map(
    (await Lead.find({ _id: { $in: rows.map((r) => r.lead) } }).select("name").lean()).map((l) => [String(l._id), l.name]),
  );
  const accounts = new Map(
    (await EmailAccount.find({ _id: { $in: rows.map((r) => r.emailAccount) } }).select("email").lean()).map((a) => [String(a._id), a.email]),
  );

  // Mailboxes this user can read replies from, with their sync status, for the "Check now" bar.
  const mailboxes = await EmailAccount.find({ ...(await accountFilter(user)), active: true }).select("email type inbox").sort({ createdAt: 1 }).lean();

  return {
    items: rows.map((r) => ({
      id: String(r._id),
      leadId: String(r.lead),
      leadName: leads.get(String(r.lead)) ?? null,
      account: accounts.get(String(r.emailAccount)) ?? null,
      fromEmail: r.fromEmail,
      fromName: r.fromName ?? null,
      subject: r.subject ?? "",
      snippet: r.snippet ?? "",
      receivedAt: r.receivedAt,
      read: Boolean(r.readAt),
      attachments: (r.attachments ?? []).length,
    })),
    total,
    unread,
    page,
    pageSize: PAGE,
    mailboxes: mailboxes.map((m) => ({
      id: String(m._id),
      email: m.email,
      type: m.type,
      enabled: m.inbox?.enabled !== false,
      lastSyncAt: m.inbox?.lastSyncAt ?? null,
      error: m.inbox?.error ?? null,
    })),
  };
});
