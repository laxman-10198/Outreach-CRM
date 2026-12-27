import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import type { z } from "zod";
import type { inboxSendSchema } from "@/lib/schemas";
import { sanitizeEmailHtml } from "@/lib/sanitize-email-html";
import { assertCanUseAccount } from "../lib/accounts";
import type { SessionUser } from "../lib/auth";
import { decryptJSON } from "../lib/crypto";
import { badRequest, notFound, ProviderError } from "../lib/errors";
import { normalizeEmail } from "../lib/normalize";
import { canSeeInbox } from "../lib/inbox-scope";
import { canSee } from "../lib/scope";
import { CampaignMessage, Contact, EmailAccount, InboxMessage, Lead, MailDraft, User } from "../models";
import { logActivity } from "./activity.service";
import { assertBillingOk } from "./billing.service";
import { GMAIL_MODIFY, gmailAccessToken, sendEmail, type GmailCredentials } from "./email.service";
import { upsertBusinessAsLead } from "./lead.service";
import { releaseQuota, reserveQuota } from "./quota.service";
import { unsubscribeUrl } from "./sender.service";
import { htmlToText, leadVars, render } from "./template.service";

/**
 * The Inbox as a mail client: write new mail, reply, reply all and forward from the company's sending accounts,
 * with Cc / Bcc and attachments. Everything sent is kept on the lead's history, and replies to it come back to
 * the Inbox (also from people who were only copied).
 */

export const MAX_RECIPIENTS = 50;
export const MAX_ATTACHMENTS = 10;
/** The server's upload limit is 10 MB per request; leave room for the message itself. */
export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const BLOCKED_EXT = /\.(exe|msi|bat|cmd|com|scr|pif|cpl|js|jse|vbs|vbe|wsf|wsh|ps1|psm1|jar|lnk|hta|reg|dll|sys|iso|img|vhd|apk|app|dmg)$/i;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paragraphs = (s: string) =>
  s
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, "<br/>")}</p>`)
    .join("");
const stripTags = (html: string) => htmlToText(html).replace(/\s+/g, " ").trim();

export type SendInput = z.infer<typeof inboxSendSchema>;
export type Upload = { name: string; type: string; size: number; data: Buffer };

type Source = {
  kind: "in" | "out";
  /** Unset for received mail that isn't from a lead. */
  lead?: Types.ObjectId | null;
  contact?: Types.ObjectId | null;
  emailAccount: Types.ObjectId;
  /** Who wrote it, for the quote header. */
  from: string;
  to: string[];
  cc: string[];
  at: Date;
  subject: string;
  html: string | null;
  text: string;
  messageId: string | null;
  references: string;
  gmailThreadId: string | null;
  inboxId?: Types.ObjectId;
  fromEmail?: string;
  unread?: boolean;
};

async function loadSource(user: SessionUser, kind: "in" | "out", id: string): Promise<Source> {
  if (kind === "in") {
    const m = await InboxMessage.findById(id).lean();
    if (!m || m.purgedAt || !(await canSeeInbox(user, m))) throw notFound("Message not found");
    return {
      kind,
      lead: m.lead,
      contact: m.contact,
      emailAccount: m.emailAccount,
      from: m.fromName ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail,
      to: m.toList?.length ? m.toList : m.to ? [m.to] : [],
      cc: m.cc ?? [],
      at: m.receivedAt,
      subject: m.subject ?? "",
      html: m.html ?? null,
      text: m.text ?? "",
      messageId: m.messageId,
      references: m.references ?? "",
      gmailThreadId: m.gmailThreadId ?? null,
      inboxId: m._id,
      fromEmail: m.fromEmail,
      unread: !m.readAt,
    };
  }
  const m = await CampaignMessage.findById(id).lean();
  if (!m || m.channel !== "EMAIL" || !m.sentAt || !m.emailAccount || !(await canSeeInbox(user, m))) throw notFound("Message not found");
  const account = await EmailAccount.findById(m.emailAccount).select("email type").lean();
  // SMTP sends keep the RFC Message-ID as the provider id; Gmail's provider id is its own, so use the header we set.
  const rfc = m.messageIdHeader ?? (m.providerMessageId?.startsWith("<") ? m.providerMessageId : null);
  return {
    kind,
    lead: m.lead,
    contact: m.contact,
    emailAccount: m.emailAccount,
    from: account?.email ?? "",
    to: m.recipients?.length ? m.recipients : m.to ? [m.to] : [],
    cc: m.cc ?? [],
    at: m.sentAt,
    subject: m.subject ?? "",
    html: m.html ?? null,
    text: m.text ?? "",
    messageId: rfc ?? null,
    references: "",
    gmailThreadId: account?.type === "GMAIL" ? (m.threadId ?? null) : null,
  };
}

function cleanList(list: string[], label: string) {
  const out: string[] = [];
  for (const raw of list) {
    const v = raw.trim();
    if (!v) continue;
    const email = normalizeEmail(v.match(/<([^>]+)>/)?.[1] ?? v);
    if (!email) throw badRequest(`"${v.slice(0, 80)}" in ${label} isn't a valid email address`);
    if (!out.includes(email)) out.push(email);
  }
  return out;
}

function quoteOf(source: Source, mode: "reply" | "reply_all" | "forward") {
  const body = source.html ? sanitizeEmailHtml(source.html.slice(0, 200_000)) : paragraphs(source.text.slice(0, 20_000));
  const when = source.at.toUTCString();
  if (mode === "forward") {
    const head = [
      `From: ${esc(source.from)}`,
      `Date: ${esc(when)}`,
      `Subject: ${esc(source.subject)}`,
      source.to.length ? `To: ${esc(source.to.join(", "))}` : "",
      source.cc.length ? `Cc: ${esc(source.cc.join(", "))}` : "",
    ]
      .filter(Boolean)
      .join("<br/>");
    return `<div style="margin-top:20px;font-size:13px;color:#374151">---------- Forwarded message ---------<br/>${head}</div><div style="margin-top:12px">${body}</div>`;
  }
  return (
    `<div style="margin-top:20px;color:#6b7280;font-size:13px">On ${esc(when)}, ${esc(source.from)} wrote:</div>` +
    `<blockquote style="margin:4px 0 0;padding-left:12px;border-left:3px solid #e5e7eb;color:#4b5563">${body}</blockquote>`
  );
}

function readUploads(files: Upload[]) {
  if (files.length > MAX_ATTACHMENTS) throw badRequest(`Attach at most ${MAX_ATTACHMENTS} files`);
  const total = files.reduce((n, f) => n + f.size, 0);
  if (total > MAX_ATTACHMENT_BYTES) throw badRequest(`Attachments can be up to ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB in total`);
  return files.map((f) => {
    const name = (f.name.split(/[\\/]/).pop() || "attachment").replace(/[\u0000-\u001f"]/g, "").slice(0, 150) || "attachment";
    if (BLOCKED_EXT.test(name)) throw badRequest(`"${name}" can't be sent: program and script files are blocked`);
    return { filename: name, content: f.data, contentType: f.type || "application/octet-stream" };
  });
}

/** Sends a new mail, reply, reply-all or forward straight away. */
export async function sendMail(user: SessionUser, b: SendInput, uploads: Upload[]) {
  const source = b.mode !== "new" ? await loadSource(user, b.sourceKind!, b.sourceId!) : null;
  const replying = b.mode === "reply" || b.mode === "reply_all";

  // Replies go out from the mailbox the conversation is on, so they stay in the same thread.
  const accountId = replying ? String(source!.emailAccount) : b.accountId;
  if (!accountId) throw badRequest("Pick the account to send from");
  await assertBillingOk(user);
  await assertCanUseAccount(user, EmailAccount, accountId);
  const account = await EmailAccount.findById(accountId).select("email displayName replyTo active dailyLimit type").lean();
  if (!account?.active) throw badRequest(`${account?.email ?? "This mailbox"} is turned off. Turn it on under Email to send from it.`);

  const to = cleanList(b.to, "To");
  const cc = cleanList(b.cc, "Cc").filter((e) => !to.includes(e));
  const bcc = cleanList(b.bcc, "Bcc").filter((e) => !to.includes(e) && !cc.includes(e));
  if (!to.length) throw badRequest("Add at least one recipient");
  if (to.length + cc.length + bcc.length > MAX_RECIPIENTS) throw badRequest(`Send to at most ${MAX_RECIPIENTS} people at once`);
  const everyone = [...to, ...cc, ...bcc];

  // Do-not-contact and unsubscribed addresses (on the company's own leads) are never written to.
  const optedOut = await Contact.find({ normalizedEmail: { $in: everyone }, emailOptOut: true }).select("normalizedEmail lead").lean();
  const blockedLeads = await Lead.find({ $or: [{ _id: { $in: optedOut.map((c) => c.lead) } }, { email: { $in: everyone }, status: "DO_NOT_CONTACT" }] })
    .select("owner email status")
    .lean();
  const blocked = new Set<string>();
  for (const l of blockedLeads) {
    if (!canSee(user, l.owner)) continue;
    if (l.status === "DO_NOT_CONTACT" && l.email) blocked.add(l.email.toLowerCase());
    for (const c of optedOut) if (String(c.lead) === String(l._id) && c.normalizedEmail) blocked.add(c.normalizedEmail);
  }
  const stop = everyone.filter((e) => blocked.has(e));
  if (stop.length) throw badRequest(`${stop.join(", ")} ${stop.length > 1 ? "have" : "has"} unsubscribed or is marked do-not-contact. Remove ${stop.length > 1 ? "them" : "it"} to send.`);

  const files = readUploads(uploads);

  // The lead this mail belongs to: the conversation's, or each To address (added to the sender's leads) for new
  // mail and for answers to mail that wasn't from a lead.
  let leadIds: Types.ObjectId[];
  let newLeads = 0;
  if (source?.lead) {
    leadIds = [source.lead];
  } else {
    leadIds = [];
    for (const email of to) {
      const r = await upsertBusinessAsLead({ name: email, email, emailSource: "manual" }, { userId: user.id, company: user.company, source: "MANUAL" });
      leadIds.push(new Types.ObjectId(String(r.leadId)));
      if (r.outcome !== "existing") newLeads++;
    }
  }
  const lead = await Lead.findById(leadIds[0]).lean();
  if (!lead) throw notFound("Lead not found");
  if (lead.status === "DO_NOT_CONTACT" && b.mode !== "forward") throw badRequest("This lead is marked do-not-contact");
  const contact = source?.contact
    ? await Contact.findById(source.contact).select("name").lean()
    : await Contact.findOne({ lead: lead._id, isPrimary: true }).select("name").lean();
  const owner = lead.owner ? await User.findById(lead.owner).select("name").lean() : null;

  const id = new Types.ObjectId();
  const vars = leadVars({
    lead,
    contactName: contact?.name,
    sender: { name: account.displayName ?? user.name, email: account.email },
    employeeName: owner?.name ?? user.name,
    unsubscribeUrl: unsubscribeUrl(String(id)),
  });
  const subject = render(b.subject, vars).slice(0, 500) || "(no subject)";
  let body = render(sanitizeEmailHtml(b.html), vars, { html: true });
  if (!stripTags(body) && !/<img\b/i.test(body) && !files.length && b.mode !== "forward") throw badRequest("Write a message");
  body = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#111827">${body}</div>`;
  const html = source && b.mode !== "new" ? body + quoteOf(source, b.mode) : body;

  const domain = account.email.split("@")[1] || "mail.local";
  const messageIdHeader = `<${String(id)}.${randomBytes(6).toString("hex")}@${domain}>`;
  const headers: Record<string, string> = {};
  if (replying && source?.messageId) {
    headers["In-Reply-To"] = source.messageId;
    headers.References = [...new Set([...source.references.split(/\s+/), source.messageId].filter(Boolean))].join(" ").slice(0, 4000);
  }

  if ((await reserveQuota("email", accountId, account.dailyLimit, 1)) === 0) throw badRequest(`${account.email} reached its daily sending limit. Try again tomorrow.`);
  let result;
  try {
    result = await sendEmail(accountId, {
      from: { name: account.displayName ?? undefined, email: account.email },
      to,
      cc,
      bcc,
      replyTo: account.replyTo ?? undefined,
      subject,
      html,
      text: htmlToText(html),
      headers,
      messageId: messageIdHeader,
      threadId: replying && account.type === "GMAIL" ? (source?.gmailThreadId ?? undefined) : undefined,
      attachments: files,
    });
  } catch (e) {
    await releaseQuota("email", accountId, 1);
    throw badRequest(`Couldn't send: ${e instanceof ProviderError || e instanceof Error ? e.message : "unknown error"}`);
  }

  await CampaignMessage.create({
    _id: id,
    kind: "DIRECT",
    channel: "EMAIL",
    lead: lead._id,
    contact: source?.contact ?? contact?._id,
    emailAccount: account._id,
    to: to[0],
    recipients: to,
    cc: cc.length ? cc : undefined,
    bcc: bcc.length ? bcc : undefined,
    attachments: files.length ? files.map((f) => ({ name: f.filename, size: f.content.length, contentType: f.contentType })) : undefined,
    subject,
    html,
    text: htmlToText(body).slice(0, 20_000),
    status: "SENT",
    attempts: 1,
    sentAt: new Date(),
    providerMessageId: result.providerMessageId,
    threadId: result.threadId,
    messageIdHeader,
    createdBy: user.id,
    owner: lead.owner,
  });
  if (source?.inboxId && source.unread) await InboxMessage.updateOne({ _id: source.inboxId }, { $set: { readAt: new Date(), readBy: user.id } });
  // Answered mail that wasn't from a lead: link it to the lead its sender now is, so the conversation shows together.
  if (source?.inboxId && !source.lead && source.fromEmail && replying) {
    const theirs = await Lead.findOne({ _id: { $in: leadIds }, email: source.fromEmail }).select("_id").lean();
    if (theirs) await InboxMessage.updateOne({ _id: source.inboxId, lead: null }, { $set: { lead: theirs._id } });
  }
  if (b.draftId) await MailDraft.deleteOne({ _id: b.draftId, owner: user.id });
  const title = b.mode === "forward" ? "Forwarded an email" : replying ? "Replied by email" : "Email sent";
  for (const leadId of leadIds) {
    await logActivity({ lead: leadId, type: "EMAIL_SENT", title, description: subject, channel: "EMAIL", message: id, user: user.id });
  }
  return { id: String(id), leadId: String(lead._id), newLeads };
}

// ─── Reading ────────────────────────────────────────────────────────────────

export type ThreadEntry = {
  id: string;
  kind: "in" | "out";
  at: Date | null;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  html: string | null;
  text: string;
  campaign: boolean;
  attachments: { name: string; size: number }[];
  /** The company mailbox it was sent from / received in. */
  account: string;
};

/** Every email with a lead (sent and received), oldest first: the conversation shown in the reading pane. */
/** The email conversation with a lead, within one mailbox (mail belongs to its mailbox's employee). */
export async function leadThread(leadId: Types.ObjectId | string, mailbox: Types.ObjectId | null | undefined, limit = 40): Promise<ThreadEntry[]> {
  const [sent, received] = await Promise.all([
    CampaignMessage.find({ lead: leadId, emailAccount: mailbox, channel: "EMAIL", sentAt: { $ne: null } })
      .select("subject text html sentAt to recipients cc campaign emailAccount attachments")
      .sort({ sentAt: -1 })
      .limit(limit)
      .lean(),
    InboxMessage.find({ lead: leadId, emailAccount: mailbox, deletedAt: null })
      .select("subject text html fromEmail fromName receivedAt to toList cc attachments emailAccount")
      .sort({ receivedAt: -1 })
      .limit(limit)
      .lean(),
  ]);
  const senders = new Map(
    (await EmailAccount.find({ _id: { $in: [...sent.map((s) => s.emailAccount), ...received.map((r) => r.emailAccount)] } }).select("email").lean()).map(
      (a) => [String(a._id), a.email],
    ),
  );
  return [
    ...sent.map((s) => ({
      id: String(s._id),
      kind: "out" as const,
      at: s.sentAt ?? null,
      from: senders.get(String(s.emailAccount)) ?? "",
      to: s.recipients?.length ? s.recipients : s.to ? [s.to] : [],
      cc: s.cc ?? [],
      subject: s.subject ?? "",
      html: s.html ?? null,
      text: s.text ?? "",
      campaign: Boolean(s.campaign),
      attachments: (s.attachments ?? []).map((a) => ({ name: a.name ?? "attachment", size: a.size ?? 0 })),
      account: senders.get(String(s.emailAccount)) ?? "",
    })),
    ...received.map((r) => ({
      id: String(r._id),
      kind: "in" as const,
      at: r.receivedAt,
      from: r.fromName ? `${r.fromName} <${r.fromEmail}>` : r.fromEmail,
      to: r.toList?.length ? r.toList : r.to ? [r.to] : [],
      cc: r.cc ?? [],
      subject: r.subject ?? "",
      html: r.html ?? null,
      text: r.text ?? "",
      campaign: false,
      attachments: (r.attachments ?? []).map((a) => ({ name: a.name ?? "attachment", size: a.size ?? 0 })),
      account: senders.get(String(r.emailAccount)) ?? "",
    })),
  ]
    .sort((a, b) => new Date(a.at ?? 0).getTime() - new Date(b.at ?? 0).getTime())
    .slice(-limit);
}

/** Takes a reply out of the mailbox's Trash again (Gmail). IMAP mailboxes keep it in their Trash. */
export async function restoreInMailbox(msg: { emailAccount: unknown; gmailId?: string | null }) {
  if (!msg.gmailId) return false;
  const account = await EmailAccount.findById(msg.emailAccount).select("+credentials type").lean();
  if (!account || account.type !== "GMAIL") return false;
  try {
    const creds = decryptJSON<GmailCredentials>(account.credentials);
    if (!creds.scope?.includes(GMAIL_MODIFY)) return false;
    const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msg.gmailId)}/untrash`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await gmailAccessToken(String(account._id), creds)}` },
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}
