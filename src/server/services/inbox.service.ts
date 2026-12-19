import type { Types } from "mongoose";
import { ImapFlow } from "imapflow";
import { simpleParser, type AddressObject, type ParsedMail } from "mailparser";
import { CampaignMessage, Contact, EmailAccount, InboxMessage, Lead } from "../models";
import { decryptJSON } from "../lib/crypto";
import { normalizeEmail } from "../lib/normalize";
import { GMAIL_MODIFY, gmailAccessToken, type GmailCredentials, type SmtpCredentials } from "./email.service";
import { logActivity } from "./activity.service";

/**
 * Lead replies → the CRM Inbox.
 * Each sending account's inbox is read (IMAP for SMTP senders, the Gmail API for Gmail) and only mail
 * from an address that account has already emailed, or that answers one of its messages, is kept.
 * Everything else in the mailbox (OTP codes, bills, newsletters, colleagues…) is never stored.
 */

const FIRST_SYNC_DAYS = 14;
const MAX_PER_RUN = 200;
const MAX_SIZE = 10 * 1024 * 1024; // skip anything bigger than 10 MB (attachments): it stays in the mailbox
const MAX_HTML = 300_000;
const MAX_TEXT = 100_000;

type AccountDoc = {
  _id: Types.ObjectId;
  type: "GMAIL" | "SMTP";
  email: string;
  credentials: string;
  inbox?: { lastUid?: number | null; uidValidity?: string | null; gmailAfter?: number | null } | null;
};

// ─── Matching ──────────────────────────────────────────────────────────────

function messageIds(header: string | string[] | undefined | null) {
  const list = Array.isArray(header) ? header.join(" ") : (header ?? "");
  return list.match(/<[^<>\s]+>/g) ?? [];
}

/** The outbound message (sent from this account) the mail answers, or null if it isn't from a lead. */
async function matchOutbound(accountId: Types.ObjectId, fromEmail: string, refs: string[]) {
  const sent = { emailAccount: accountId, channel: "EMAIL" as const, sentAt: { $ne: null } };
  if (refs.length) {
    const byRef = await CampaignMessage.findOne({ ...sent, $or: [{ providerMessageId: { $in: refs } }, { messageIdHeader: { $in: refs } }] })
      .sort({ sentAt: -1 })
      .lean();
    if (byRef) return byRef;
  }
  return CampaignMessage.findOne({ ...sent, $or: [{ to: fromEmail }, { recipients: fromEmail }, { cc: fromEmail }] })
    .sort({ sentAt: -1 })
    .lean();
}

/** Addresses this account has emailed, out of `candidates` (one query for a whole batch). */
async function emailedAddresses(accountId: Types.ObjectId, candidates: string[]) {
  if (!candidates.length) return new Set<string>();
  const sent = { emailAccount: accountId, channel: "EMAIL" as const, sentAt: { $ne: null } };
  const lists = await Promise.all(
    (["to", "recipients", "cc"] as const).map((f) => CampaignMessage.distinct(f, { ...sent, [f]: { $in: candidates } })),
  );
  const wanted = new Set(candidates);
  return new Set(lists.flat().map(String).filter((a) => wanted.has(a)));
}

/** Message ids (out of `refs`) of mail this account sent: a reply that references one is a lead's reply. */
async function sentIds(accountId: Types.ObjectId, refs: string[]) {
  if (!refs.length) return new Set<string>();
  const q = { emailAccount: accountId };
  const [a, b] = await Promise.all([
    CampaignMessage.distinct("providerMessageId", { ...q, providerMessageId: { $in: refs } }),
    CampaignMessage.distinct("messageIdHeader", { ...q, messageIdHeader: { $in: refs } }),
  ]);
  return new Set([...a, ...b].map(String));
}

function firstAddress(a: AddressObject | AddressObject[] | undefined) {
  const v = (Array.isArray(a) ? a[0] : a)?.value?.[0];
  return { email: normalizeEmail(v?.address ?? "") ?? "", name: v?.name || undefined };
}

function addresses(a: AddressObject | AddressObject[] | undefined) {
  const list = (Array.isArray(a) ? a : a ? [a] : []).flatMap((x) => x.value ?? []);
  return [...new Set(list.map((v) => normalizeEmail(v.address ?? "")).filter((e): e is string => !!e))].slice(0, 50);
}

function snippetOf(text: string) {
  // Drop the quoted original ("On … wrote:" and "> " lines) so the preview shows what the lead wrote.
  const own = text.split(/\n(?:On .{0,200}wrote:|-{2,} ?Original Message|From: )/i)[0];
  return own
    .split("\n")
    .filter((l) => !l.trim().startsWith(">"))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/** Stores one parsed reply. Returns true if it was new. */
async function saveReply(
  account: AccountDoc,
  mail: ParsedMail,
  where: { imapUid?: number; imapFolder?: string; gmailId?: string; gmailThreadId?: string },
) {
  const from = firstAddress(mail.from);
  if (!from.email || from.email === account.email) return false;
  const refs = [...messageIds(mail.inReplyTo), ...messageIds(mail.references)];
  const outbound = await matchOutbound(account._id, from.email, refs);
  if (!outbound) return false;
  const lead = await Lead.findById(outbound.lead).select("owner").lean();
  if (!lead?.owner) return false;

  const messageId = mail.messageId || `<${where.gmailId ?? `${where.imapFolder}-${where.imapUid}`}@${account.email}>`;
  if (await InboxMessage.exists({ emailAccount: account._id, messageId })) return false;

  const text = (mail.text ?? "").slice(0, MAX_TEXT);
  const html = typeof mail.html === "string" ? mail.html.slice(0, MAX_HTML) : undefined;
  const contact = await Contact.findOne({ lead: lead._id, normalizedEmail: from.email }).select("_id").lean();
  try {
    await InboxMessage.create({
      emailAccount: account._id,
      lead: lead._id,
      contact: contact?._id,
      inReplyToMessage: outbound._id,
      owner: lead.owner,
      fromEmail: from.email,
      fromName: from.name,
      to: account.email,
      toList: addresses(mail.to),
      cc: addresses(mail.cc),
      subject: mail.subject?.slice(0, 500),
      text,
      html,
      snippet: snippetOf(text),
      attachments: (mail.attachments ?? [])
        .filter((a) => a.contentDisposition !== "inline")
        .slice(0, 20)
        .map((a) => ({ name: a.filename ?? "attachment", size: a.size, contentType: a.contentType })),
      messageId,
      references: [...new Set([...messageIds(mail.references), mail.messageId].filter(Boolean))].join(" ").slice(0, 4000),
      ...where,
      receivedAt: mail.date ?? new Date(),
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return false; // stored by a parallel run
    throw e;
  }

  if (!outbound.repliedAt) await CampaignMessage.updateOne({ _id: outbound._id }, { $set: { repliedAt: mail.date ?? new Date() } });
  await logActivity({
    lead: lead._id,
    type: "CUSTOMER_REPLIED",
    title: "Customer replied by email",
    description: mail.subject?.slice(0, 200),
    channel: "EMAIL",
    campaign: outbound.campaign ?? undefined,
    message: outbound._id,
  });
  return true;
}

// ─── IMAP (SMTP senders) ───────────────────────────────────────────────────

/** The IMAP server that goes with an SMTP host: smtp.titan.email → imap.titan.email, smtpout.secureserver.net → imap.secureserver.net. */
export function imapHostFor(smtpHost: string) {
  const h = smtpHost.toLowerCase().trim();
  if (/(^|\.)office365\.com$|^smtp-mail\.outlook\.com$/.test(h)) return "outlook.office365.com";
  return h.replace(/^(smtpout|smtp|mail|send)\./, "imap.");
}

export function imapClient(c: SmtpCredentials) {
  const port = c.imapPort ?? 993;
  return new ImapFlow({
    host: c.imapHost || imapHostFor(c.host),
    port,
    secure: port === 993,
    auth: { user: c.username, pass: c.password },
    logger: false,
    socketTimeout: 60_000,
    connectionTimeout: 20_000,
  });
}

/** Checks the IMAP login (used when an SMTP sender is saved). Returns an error message, or null if it works. */
export async function verifyImap(c: SmtpCredentials): Promise<string | null> {
  const client = imapClient(c);
  try {
    await client.connect();
    await client.logout();
    return null;
  } catch (e) {
    client.close();
    return (e as { responseText?: string; message: string }).responseText ?? (e as Error).message;
  }
}

async function syncImap(account: AccountDoc) {
  const creds = decryptJSON<SmtpCredentials>(account.credentials);
  const client = imapClient(creds);
  await client.connect();
  let added = 0;
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const box = client.mailbox;
      if (!box) throw new Error("Couldn't open INBOX");
      const validity = String(box.uidValidity);
      const sameBox = account.inbox?.uidValidity === validity && account.inbox?.lastUid;
      const lastUid = sameBox ? Number(account.inbox!.lastUid) : 0;

      const found = sameBox
        ? await client.search({ uid: `${lastUid + 1}:*` }, { uid: true })
        : await client.search({ since: new Date(Date.now() - FIRST_SYNC_DAYS * 86400_000) }, { uid: true });
      // "N:*" also returns the newest message when nothing is newer than N.
      const uids = (found || []).filter((u) => u > lastUid).sort((a, b) => a - b).slice(0, MAX_PER_RUN);

      if (uids.length) {
        const heads: { uid: number; from: string; refs: string[]; size: number }[] = [];
        for await (const m of client.fetch(uids, { uid: true, envelope: true, size: true }, { uid: true })) {
          heads.push({
            uid: m.uid,
            from: normalizeEmail(m.envelope?.from?.[0]?.address ?? "") ?? "",
            refs: messageIds(m.envelope?.inReplyTo),
            size: m.size ?? 0,
          });
        }
        const emailed = await emailedAddresses(account._id, [...new Set(heads.map((h) => h.from).filter(Boolean))]);
        const refHits = await sentIds(account._id, heads.flatMap((h) => h.refs));
        for (const h of heads) {
          if (h.size > MAX_SIZE || h.from === account.email) continue;
          if (!emailed.has(h.from) && !h.refs.some((r) => refHits.has(r))) continue;
          const msg = await client.fetchOne(String(h.uid), { source: true }, { uid: true });
          if (!msg || !msg.source) continue;
          if (await saveReply(account, await simpleParser(msg.source), { imapUid: h.uid, imapFolder: "INBOX" })) added++;
        }
      }
      const maxUid = uids.length ? uids[uids.length - 1] : lastUid || Number(box.uidNext) - 1;
      await EmailAccount.updateOne({ _id: account._id }, { $set: { "inbox.uidValidity": validity, "inbox.lastUid": Math.max(maxUid, lastUid) } });
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
  return added;
}

// ─── Gmail ─────────────────────────────────────────────────────────────────

async function gmailFetch<T>(accountId: string, creds: GmailCredentials, path: string, init?: RequestInit): Promise<T> {
  const go = async (force: boolean) =>
    fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${await gmailAccessToken(accountId, creds, force)}`, ...(init?.headers ?? {}) },
      cache: "no-store",
    });
  let res = await go(false);
  if (res.status === 401) res = await go(true);
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Gmail: ${json.error?.message ?? res.statusText}`);
  return json;
}

export class InboxAccessError extends Error {}

function gmailCanRead(creds: GmailCredentials) {
  return Boolean(creds.scope?.includes(GMAIL_MODIFY));
}

async function syncGmail(account: AccountDoc) {
  const id = String(account._id);
  const creds = decryptJSON<GmailCredentials>(account.credentials);
  if (!gmailCanRead(creds)) throw new InboxAccessError("Reconnect this Gmail account to let the CRM read lead replies.");
  const after = account.inbox?.gmailAfter ?? Date.now() - FIRST_SYNC_DAYS * 86400_000;
  const q = `in:inbox -from:me after:${Math.floor(after / 1000)}`;
  const list = await gmailFetch<{ messages?: { id: string; threadId: string }[] }>(id, creds, `messages?maxResults=${MAX_PER_RUN}&q=${encodeURIComponent(q)}`);
  let newest = after;
  let added = 0;
  const heads: { id: string; threadId: string; from: string; refs: string[]; size: number }[] = [];
  for (const m of list.messages ?? []) {
    if (await InboxMessage.exists({ emailAccount: account._id, gmailId: m.id })) continue;
    const meta = await gmailFetch<{ internalDate?: string; sizeEstimate?: number; payload?: { headers?: { name: string; value: string }[] } }>(
      id,
      creds,
      `messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=In-Reply-To&metadataHeaders=References`,
    );
    const header = (n: string) => meta.payload?.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? "";
    const fromRaw = header("from");
    heads.push({
      id: m.id,
      threadId: m.threadId,
      from: normalizeEmail(fromRaw.match(/<([^>]+)>/)?.[1] ?? fromRaw) ?? "",
      refs: [...messageIds(header("in-reply-to")), ...messageIds(header("references"))],
      size: meta.sizeEstimate ?? 0,
    });
    newest = Math.max(newest, Number(meta.internalDate ?? 0));
  }
  const emailed = await emailedAddresses(account._id, [...new Set(heads.map((h) => h.from).filter(Boolean))]);
  const refHits = await sentIds(account._id, heads.flatMap((h) => h.refs));
  for (const h of heads) {
    if (h.size > MAX_SIZE || h.from === account.email) continue;
    if (!emailed.has(h.from) && !h.refs.some((r) => refHits.has(r))) continue;
    const raw = await gmailFetch<{ raw?: string }>(id, creds, `messages/${h.id}?format=raw`);
    if (!raw.raw) continue;
    if (await saveReply(account, await simpleParser(Buffer.from(raw.raw, "base64url")), { gmailId: h.id, gmailThreadId: h.threadId })) added++;
  }
  // Gmail's after: is in whole seconds; keep a small overlap (duplicates are skipped).
  await EmailAccount.updateOne({ _id: account._id }, { $set: { "inbox.gmailAfter": Math.max(after, newest - 60_000) } });
  return added;
}

// ─── Public API ────────────────────────────────────────────────────────────

/** Reads new lead replies for one account. Records the outcome on the account; never throws. */
export async function syncInbox(accountId: string) {
  const account = (await EmailAccount.findById(accountId).select("+credentials").lean()) as (AccountDoc & { active?: boolean; inbox?: { enabled?: boolean } }) | null;
  if (!account || account.active === false || account.inbox?.enabled === false) return { skipped: true };
  try {
    const added = account.type === "GMAIL" ? await syncGmail(account) : await syncImap(account);
    await EmailAccount.updateOne({ _id: account._id }, { $set: { "inbox.lastSyncAt": new Date() }, $unset: { "inbox.error": 1 } });
    return { added };
  } catch (e) {
    const err = e as { responseText?: string; authenticationFailed?: boolean; message: string };
    const message = err.authenticationFailed
      ? "Couldn't sign in to read replies (IMAP). Check the mailbox password, or that IMAP is turned on for this mailbox."
      : (err.responseText ?? err.message).slice(0, 300);
    await EmailAccount.updateOne({ _id: account._id }, { $set: { "inbox.lastSyncAt": new Date(), "inbox.error": message } });
    return { error: message };
  }
}

/** Every active sender, one after another (light on a small server). */
export async function syncAllInboxes() {
  const ids = await EmailAccount.find({ active: true, status: "CONNECTED", "inbox.enabled": { $ne: false } }).distinct("_id");
  let added = 0;
  let failed = 0;
  for (const id of ids) {
    const r = await syncInbox(String(id));
    if ("added" in r) added += r.added ?? 0;
    if ("error" in r) failed++;
  }
  return { accounts: ids.length, added, failed };
}

/** Moves a reply to the mailbox's Trash too. Returns false when the mailbox couldn't be reached (the CRM copy is removed anyway). */
export async function trashInMailbox(msg: { emailAccount: unknown; imapUid?: number | null; imapFolder?: string | null; gmailId?: string | null }) {
  const account = await EmailAccount.findById(msg.emailAccount).select("+credentials type").lean();
  if (!account) return false;
  try {
    if (account.type === "GMAIL") {
      const creds = decryptJSON<GmailCredentials>(account.credentials);
      if (!msg.gmailId || !gmailCanRead(creds)) return false;
      await gmailFetch(String(account._id), creds, `messages/${msg.gmailId}/trash`, { method: "POST" });
      return true;
    }
    if (!msg.imapUid) return false;
    const client = imapClient(decryptJSON<SmtpCredentials>(account.credentials));
    await client.connect();
    try {
      const trash = (await client.list()).find((b) => b.specialUse === "\\Trash")?.path;
      const lock = await client.getMailboxLock(msg.imapFolder || "INBOX");
      try {
        if (trash) await client.messageMove(String(msg.imapUid), trash, { uid: true });
        else await client.messageDelete(String(msg.imapUid), { uid: true });
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => client.close());
    }
    return true;
  } catch {
    return false;
  }
}
