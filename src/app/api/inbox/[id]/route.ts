import { inboxUpdateSchema } from "@/lib/schemas";
import { accountFilter } from "@/server/lib/accounts";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { notFound } from "@/server/lib/errors";
import { canSee } from "@/server/lib/scope";
import type { SessionUser } from "@/server/lib/auth";
import { CampaignMessage, EmailAccount, InboxMessage, Lead } from "@/server/models";
import { trashInMailbox } from "@/server/services/inbox.service";

async function load(user: SessionUser, id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw notFound("Message not found");
  const msg = await InboxMessage.findById(id).lean();
  if (!msg || msg.deletedAt || !canSee(user, msg.owner)) throw notFound("Message not found");
  return msg;
}

/** One reply, plus the whole email conversation with that lead (sent and received), oldest first. */
export const GET = authed<{ id: string }>({ feature: "email" }, async ({ user, params }) => {
  const msg = await load(user, params.id);
  if (!msg.readAt) await InboxMessage.updateOne({ _id: msg._id }, { $set: { readAt: new Date(), readBy: user.id } });

  const [lead, account, canReply, sent, received] = await Promise.all([
    Lead.findById(msg.lead).select("name email status").lean(),
    EmailAccount.findById(msg.emailAccount).select("email displayName").lean(),
    EmailAccount.exists({ _id: msg.emailAccount, active: true, ...(await accountFilter(user)) }),
    CampaignMessage.find({ lead: msg.lead, channel: "EMAIL", sentAt: { $ne: null } })
      .select("subject text html sentAt to kind campaign emailAccount")
      .sort({ sentAt: -1 })
      .limit(30)
      .lean(),
    InboxMessage.find({ lead: msg.lead, deletedAt: null }).select("subject text fromEmail fromName receivedAt").sort({ receivedAt: -1 }).limit(30).lean(),
  ]);
  const senders = new Map(
    (await EmailAccount.find({ _id: { $in: sent.map((s) => s.emailAccount) } }).select("email").lean()).map((a) => [String(a._id), a.email]),
  );

  const thread = [
    ...sent.map((s) => ({
      id: String(s._id),
      direction: "out" as const,
      at: s.sentAt,
      subject: s.subject ?? "",
      text: s.text ?? (s.html ? s.html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000) : ""),
      from: senders.get(String(s.emailAccount)) ?? "",
      campaign: Boolean(s.campaign),
    })),
    ...received.map((r) => ({
      id: String(r._id),
      direction: "in" as const,
      at: r.receivedAt,
      subject: r.subject ?? "",
      text: r.text ?? "",
      from: r.fromName ? `${r.fromName} <${r.fromEmail}>` : r.fromEmail,
      campaign: false,
    })),
  ].sort((a, b) => new Date(a.at ?? 0).getTime() - new Date(b.at ?? 0).getTime());

  return {
    message: {
      id: String(msg._id),
      fromEmail: msg.fromEmail,
      fromName: msg.fromName ?? null,
      to: msg.to ?? account?.email ?? "",
      subject: msg.subject ?? "",
      text: msg.text ?? "",
      html: msg.html ?? null,
      receivedAt: msg.receivedAt,
      attachments: msg.attachments ?? [],
    },
    lead: lead ? { id: String(lead._id), name: lead.name, email: lead.email ?? null, status: lead.status } : null,
    account: account ? { id: String(account._id), email: account.email } : null,
    canReply: Boolean(canReply) && lead?.status !== "DO_NOT_CONTACT",
    thread,
  };
});

/** Mark read / unread. */
export const PATCH = authed<{ id: string }>({ feature: "email" }, async ({ req, user, params }) => {
  const { read } = await parseBody(req, inboxUpdateSchema);
  const msg = await load(user, params.id);
  await InboxMessage.updateOne({ _id: msg._id }, read ? { $set: { readAt: new Date(), readBy: user.id } } : { $unset: { readAt: 1, readBy: 1 } });
  return { ok: true };
});

/** Removes the reply from the CRM Inbox and moves it to the mailbox's Trash. */
export const DELETE = authed<{ id: string }>({ feature: "email" }, async ({ req, user, params }) => {
  const msg = await load(user, params.id);
  await InboxMessage.updateOne({ _id: msg._id }, { $set: { deletedAt: new Date(), deletedBy: user.id } });
  const mailbox = await trashInMailbox(msg);
  await audit(req, user.id, "inbox.delete", "inboxMessage", String(msg._id), { from: msg.fromEmail, mailbox });
  return { ok: true, mailbox };
});
