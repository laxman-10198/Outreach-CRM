import { inboxUpdateSchema } from "@/lib/schemas";
import { accountFilter } from "@/server/lib/accounts";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { notFound } from "@/server/lib/errors";
import { assertCanChangeMail, canSeeInbox } from "@/server/lib/inbox-scope";
import { isSuperAdmin } from "@/server/lib/auth";
import type { SessionUser } from "@/server/lib/auth";
import { EmailAccount, InboxMessage, Lead } from "@/server/models";
import { trashInMailbox } from "@/server/services/inbox.service";
import { leadThread, restoreInMailbox } from "@/server/services/mailbox.service";

async function load(user: SessionUser, id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw notFound("Message not found");
  const msg = await InboxMessage.findById(id).lean();
  if (!msg || msg.purgedAt || !(await canSeeInbox(user, msg))) throw notFound("Message not found");
  return msg;
}

/** One received email, plus (for a lead's mail) the whole email conversation with that lead, oldest first. */
export const GET = authed<{ id: string }>({ feature: "email" }, async ({ user, params }) => {
  const msg = await load(user, params.id);
  // The Super Admin only looks: the mail stays unread for its employee.
  if (!msg.readAt && !isSuperAdmin(user)) await InboxMessage.updateOne({ _id: msg._id }, { $set: { readAt: new Date(), readBy: user.id } });

  const [lead, account, canSend, thread] = await Promise.all([
    msg.lead ? Lead.findById(msg.lead).select("name email status").lean() : null,
    EmailAccount.findById(msg.emailAccount).select("email displayName").lean(),
    isSuperAdmin(user) ? null : EmailAccount.exists({ $and: [{ _id: msg.emailAccount, active: true }, await accountFilter(user)] }),
    msg.lead ? leadThread(msg.lead, msg.emailAccount) : [],
  ]);

  return {
    message: {
      id: String(msg._id),
      kind: "in" as const,
      from: msg.fromName ? `${msg.fromName} <${msg.fromEmail}>` : msg.fromEmail,
      fromEmail: msg.fromEmail,
      fromName: msg.fromName ?? null,
      to: msg.toList?.length ? msg.toList : [msg.to ?? account?.email ?? ""].filter(Boolean),
      cc: msg.cc ?? [],
      subject: msg.subject ?? "",
      text: msg.text ?? "",
      html: msg.html ?? null,
      at: msg.receivedAt,
      attachments: msg.attachments ?? [],
      starred: Boolean(msg.starredAt),
      trashed: Boolean(msg.deletedAt),
    },
    lead: lead ? { id: String(lead._id), name: lead.name, email: lead.email ?? null, status: lead.status } : null,
    account: account ? { id: String(account._id), email: account.email } : null,
    canReply: Boolean(canSend) && lead?.status !== "DO_NOT_CONTACT",
    thread,
  };
});

/** Mark read / unread, star / unstar, or take it out of the Trash. */
export const PATCH = authed<{ id: string }>({ feature: "email" }, async ({ user, params, req }) => {
  assertCanChangeMail(user);
  const b = await parseBody(req, inboxUpdateSchema);
  const msg = await load(user, params.id);
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  if (b.read === true) Object.assign(set, { readAt: new Date(), readBy: user.id });
  if (b.read === false) Object.assign(unset, { readAt: 1, readBy: 1 });
  if (b.starred === true) set.starredAt = new Date();
  if (b.starred === false) unset.starredAt = 1;
  if (b.restore) Object.assign(unset, { deletedAt: 1, deletedBy: 1 });
  await InboxMessage.updateOne({ _id: msg._id }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  if (b.restore && msg.deletedAt) await restoreInMailbox(msg);
  return { ok: true };
});

/**
 * Delete: moves it to the Trash (and the mailbox's Trash). From the Trash (?forever=1): gone for good.
 * A trace is kept so the next mailbox check doesn't bring it back.
 */
export const DELETE = authed<{ id: string }>({ feature: "email" }, async ({ req, user, params }) => {
  assertCanChangeMail(user);
  const msg = await load(user, params.id);
  const forever = new URL(req.url).searchParams.get("forever") === "1";
  if (forever) {
    await InboxMessage.updateOne(
      { _id: msg._id },
      { $set: { purgedAt: new Date(), deletedAt: msg.deletedAt ?? new Date(), deletedBy: user.id }, $unset: { html: 1, text: 1, snippet: 1, attachments: 1 } },
    );
    await audit(req, user.id, "inbox.purge", "inboxMessage", String(msg._id), { from: msg.fromEmail });
    return { ok: true, mailbox: false };
  }
  await InboxMessage.updateOne({ _id: msg._id }, { $set: { deletedAt: new Date(), deletedBy: user.id } });
  const mailbox = msg.deletedAt ? false : await trashInMailbox(msg);
  await audit(req, user.id, "inbox.delete", "inboxMessage", String(msg._id), { from: msg.fromEmail, mailbox });
  return { ok: true, mailbox };
});
