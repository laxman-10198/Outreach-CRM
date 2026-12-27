import { accountFilter } from "@/server/lib/accounts";
import { authed } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { notFound } from "@/server/lib/errors";
import { assertCanChangeMail, canSeeInbox } from "@/server/lib/inbox-scope";
import { isSuperAdmin, type SessionUser } from "@/server/lib/auth";
import { CampaignMessage, EmailAccount, Lead } from "@/server/models";
import { leadThread } from "@/server/services/mailbox.service";

async function load(user: SessionUser, id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw notFound("Message not found");
  const msg = await CampaignMessage.findById(id).lean();
  if (!msg || msg.channel !== "EMAIL" || !msg.sentAt || !(await canSeeInbox(user, msg))) throw notFound("Message not found");
  return msg;
}

/** One sent email (from the Sent folder), plus the whole email conversation with that lead. */
export const GET = authed<{ id: string }>({ feature: "email" }, async ({ user, params }) => {
  const msg = await load(user, params.id);
  const [lead, account, canSend, thread] = await Promise.all([
    Lead.findById(msg.lead).select("name email status").lean(),
    msg.emailAccount ? EmailAccount.findById(msg.emailAccount).select("email").lean() : null,
    msg.emailAccount && !isSuperAdmin(user) ? EmailAccount.exists({ $and: [{ _id: msg.emailAccount, active: true }, await accountFilter(user)] }) : null,
    leadThread(msg.lead, msg.emailAccount),
  ]);
  return {
    message: {
      id: String(msg._id),
      kind: "out" as const,
      from: account?.email ?? "",
      fromEmail: account?.email ?? "",
      fromName: null,
      to: msg.recipients?.length ? msg.recipients : [msg.to ?? ""].filter(Boolean),
      cc: msg.cc ?? [],
      bcc: msg.bcc ?? [],
      subject: msg.subject ?? "",
      text: msg.text ?? "",
      html: msg.html ?? null,
      at: msg.sentAt,
      attachments: msg.attachments ?? [],
      starred: false,
      trashed: false,
      campaign: Boolean(msg.campaign),
    },
    lead: lead ? { id: String(lead._id), name: lead.name, email: lead.email ?? null, status: lead.status } : null,
    account: account ? { id: String(account._id), email: account.email } : null,
    canReply: Boolean(canSend) && lead?.status !== "DO_NOT_CONTACT",
    thread,
  };
});

/** Removes it from the Sent folder. The lead's history keeps it. */
export const DELETE = authed<{ id: string }>({ feature: "email" }, async ({ req, user, params }) => {
  assertCanChangeMail(user);
  const msg = await load(user, params.id);
  await CampaignMessage.updateOne({ _id: msg._id }, { $set: { hiddenAt: new Date() } });
  await audit(req, user.id, "inbox.sent.hide", "campaignMessage", String(msg._id), {});
  return { ok: true };
});
