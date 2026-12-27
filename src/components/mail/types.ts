export type Folder = "inbox" | "starred" | "drafts" | "sent" | "trash";
export type MailKind = "in" | "out";

export type MailRow = {
  id: string;
  kind: MailKind | "draft";
  /** Unset for mail that isn't from a lead. */
  leadId: string | null;
  leadName: string | null;
  account: string | null;
  /** Sender (received mail) or recipients (sent mail). */
  name: string;
  email: string;
  subject: string;
  snippet: string;
  at: string;
  read: boolean;
  starred: boolean;
  campaign: boolean;
  attachments: number;
};

export type Mailbox = {
  id: string;
  email: string;
  type: "GMAIL" | "SMTP";
  displayName?: string | null;
  replyTo?: string | null;
  connected?: boolean;
  sendError?: string | null;
  dailyLimit?: number | null;
  enabled: boolean;
  /** "ALL": every email in the mailbox comes in; "LEADS": only lead replies. */
  scope?: "ALL" | "LEADS";
  lastSyncAt: string | null;
  error: string | null;
  /** The employee it belongs to, and their company (for admins switching between mailboxes). */
  owner?: string | null;
  company?: string | null;
};

export type MailList = {
  folder: Folder;
  items: MailRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: { unread: number; starred: number; trash: number; drafts?: number };
  mailboxes: Mailbox[];
  /** The mailbox shown (one at a time; admins switch). */
  current: string | null;
  /** False for the Super Admin, who only reads. */
  canSend: boolean;
};

export type ThreadEntry = {
  id: string;
  kind: MailKind;
  at: string | null;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  html: string | null;
  text: string;
  campaign: boolean;
  attachments: { name: string; size: number }[];
  account: string;
};

export type MailDetail = {
  message: {
    id: string;
    kind: MailKind;
    from: string;
    fromEmail: string;
    fromName: string | null;
    to: string[];
    cc: string[];
    bcc?: string[];
    subject: string;
    text: string;
    html: string | null;
    at: string;
    attachments: { name: string; size: number }[];
    starred: boolean;
    trashed: boolean;
    campaign?: boolean;
  };
  lead: { id: string; name: string; email: string | null; status: string } | null;
  account: { id: string; email: string } | null;
  canReply: boolean;
  thread: ThreadEntry[];
};

export type ComposeMode = "new" | "reply" | "reply_all" | "forward";

/** What a reply / forward is written against. */
export type ComposeSource = {
  kind: MailKind;
  id: string;
  /** The other side's address (received mail) — for "Reply". */
  fromEmail: string;
  to: string[];
  cc: string[];
  subject: string;
  /** The company mailbox the conversation is on. */
  account: string;
  quotePreview: string;
};

/** A saved draft, opened again in the compose window. */
export type DraftData = {
  id: string;
  mode: ComposeMode;
  sourceKind: MailKind | null;
  sourceId: string | null;
  accountId: string | null;
  account: string | null;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string;
};

/** `fromAccount`: the mailbox to send a new mail from by default (the one being viewed). */
export type ComposeRequest = { mode: ComposeMode; source?: ComposeSource; to?: string[]; draft?: DraftData; fromAccount?: string };

/** What a reply / forward draft was written against, enough to send it and show where it goes. */
export function draftSource(d: DraftData): ComposeSource | undefined {
  if (d.mode === "new" || !d.sourceKind || !d.sourceId) return undefined;
  return { kind: d.sourceKind, id: d.sourceId, fromEmail: d.to[0] ?? "", to: d.to, cc: d.cc, subject: d.subject, account: d.account ?? "", quotePreview: "" };
}

export const addressOf = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();

export function prefixSubject(subject: string, prefix: "Re" | "Fwd") {
  const s = subject.trim();
  const rx = prefix === "Re" ? /^re:/i : /^(fwd?|fw):/i;
  return rx.test(s) ? s : `${prefix}: ${s || "(no subject)"}`;
}

/** Who a reply / reply all / forward goes to, Gmail-style. */
export function replyDefaults(mode: ComposeMode, src: ComposeSource) {
  const me = src.account.toLowerCase();
  if (mode === "forward") return { to: [], cc: [], subject: prefixSubject(src.subject, "Fwd") };
  const subject = prefixSubject(src.subject, "Re");
  if (src.kind === "out") {
    // Replying to our own sent mail: write to the same people again.
    return { to: src.to, cc: mode === "reply_all" ? src.cc : [], subject };
  }
  const to = [src.fromEmail];
  const cc = mode === "reply_all" ? [...new Set([...src.to, ...src.cc].map(addressOf))].filter((e) => e && e !== me && e !== src.fromEmail) : [];
  return { to, cc, subject };
}
