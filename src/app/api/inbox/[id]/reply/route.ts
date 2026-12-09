import { inboxReplySchema } from "@/lib/schemas";
import { assertCanUseAccount } from "@/server/lib/accounts";
import { authed, parseBody } from "@/server/lib/api";
import { badRequest, notFound } from "@/server/lib/errors";
import { canSee } from "@/server/lib/scope";
import { CampaignMessage, EmailAccount, InboxMessage, Lead } from "@/server/models";
import { logActivity } from "@/server/services/activity.service";
import { assertBillingOk } from "@/server/services/billing.service";
import { sendEmail } from "@/server/services/email.service";
import { releaseQuota, reserveQuota } from "@/server/services/quota.service";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paragraphs = (s: string) =>
  s
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, "<br/>")}</p>`)
    .join("");

/** Answers a lead's reply from the same mailbox, in the same email thread. Sent straight away. */
export const POST = authed<{ id: string }>({ feature: "email", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user, params }) => {
  const { body } = await parseBody(req, inboxReplySchema);
  if (!/^[a-f\d]{24}$/i.test(params.id)) throw notFound("Message not found");
  const msg = await InboxMessage.findById(params.id).lean();
  if (!msg || msg.deletedAt || !canSee(user, msg.owner)) throw notFound("Message not found");
  await assertBillingOk(user);
  const lead = await Lead.findById(msg.lead).select("status owner").lean();
  if (!lead) throw notFound("Lead not found");
  if (lead.status === "DO_NOT_CONTACT") throw badRequest("This lead is marked do-not-contact");
  await assertCanUseAccount(user, EmailAccount, String(msg.emailAccount));
  const account = await EmailAccount.findById(msg.emailAccount).select("email displayName replyTo active dailyLimit").lean();
  if (!account?.active) throw badRequest("This mailbox is turned off. Turn it on under Email to reply from it.");

  const accountId = String(account._id);
  if ((await reserveQuota("email", accountId, account.dailyLimit, 1)) === 0) throw badRequest("This mailbox reached its daily sending limit. Try again tomorrow.");

  const subject = /^re:/i.test(msg.subject ?? "") ? msg.subject! : `Re: ${msg.subject ?? ""}`.trim();
  const when = new Date(msg.receivedAt).toUTCString();
  const who = msg.fromName ? `${msg.fromName} &lt;${esc(msg.fromEmail)}&gt;` : esc(msg.fromEmail);
  const quoted = (msg.text ?? "").slice(0, 8000);
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#111827">${paragraphs(body)}</div>` +
    (quoted
      ? `<div style="margin-top:16px;color:#6b7280;font-size:13px">On ${esc(when)}, ${who} wrote:</div>` +
        `<blockquote style="margin:4px 0 0;padding-left:12px;border-left:3px solid #e5e7eb;color:#6b7280;font-size:13px">${paragraphs(quoted)}</blockquote>`
      : "");
  const text = `${body}\n\n${quoted ? `On ${when}, ${msg.fromName ?? msg.fromEmail} wrote:\n${quoted.split("\n").map((l) => `> ${l}`).join("\n")}` : ""}`.trim();
  const references = [...new Set([...(msg.references ?? "").split(/\s+/), msg.messageId].filter(Boolean))].join(" ");

  let result;
  try {
    result = await sendEmail(accountId, {
      from: { name: account.displayName ?? undefined, email: account.email },
      to: msg.fromEmail,
      replyTo: account.replyTo ?? undefined,
      subject,
      html,
      text,
      headers: { "In-Reply-To": msg.messageId, References: references },
      threadId: msg.gmailThreadId ?? undefined,
    });
  } catch (e) {
    await releaseQuota("email", accountId, 1);
    throw badRequest(`Couldn't send the reply: ${(e as Error).message}`);
  }

  const sent = await CampaignMessage.create({
    kind: "DIRECT",
    channel: "EMAIL",
    lead: lead._id,
    contact: msg.contact ?? undefined,
    emailAccount: account._id,
    to: msg.fromEmail,
    subject,
    html,
    text: body,
    status: "SENT",
    attempts: 1,
    sentAt: new Date(),
    providerMessageId: result.providerMessageId,
    threadId: result.threadId,
    createdBy: user.id,
    owner: lead.owner,
  });
  if (!msg.readAt) await InboxMessage.updateOne({ _id: msg._id }, { $set: { readAt: new Date(), readBy: user.id } });
  await logActivity({ lead: lead._id, type: "EMAIL_SENT", title: "Replied by email", description: subject, channel: "EMAIL", message: sent._id, user: user.id });
  return { ok: true, id: String(sent._id) };
});
