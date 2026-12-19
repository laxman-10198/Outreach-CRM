import nodemailer, { type Transporter } from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { EmailAccount } from "../models";
import { decryptJSON, encryptJSON } from "../lib/crypto";
import { env } from "../lib/env";
import { HttpError, ProviderError } from "../lib/errors";
import { keyUserById, resolveCredential } from "./credential.service";

export type OAuthClient = { clientId: string; clientSecret: string };
/** `client` is the OAuth client that issued the refresh token — refreshes must use the same one. */
export type GmailCredentials = { refreshToken: string; accessToken?: string; expiresAt?: number; scope?: string; client?: OAuthClient };
/** imapHost/imapPort: where lead replies are read from (default: the SMTP host with "smtp." → "imap.", port 993). */
export type SmtpCredentials = { host: string; port: number; secure: boolean; username: string; password: string; imapHost?: string; imapPort?: number };

export type OutgoingEmail = {
  from: { name?: string; email: string };
  to: string | string[];
  cc?: string[];
  /** Delivered but never shown to the other recipients. */
  bcc?: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  /** Gmail: keep a reply in the same conversation. */
  threadId?: string;
  /** RFC 5322 Message-ID to use (with the angle brackets). */
  messageId?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
};

export type SendResult = { providerMessageId: string; threadId?: string };

// ─── Google OAuth ──────────────────────────────────────────────────────────

export const GMAIL_MODIFY = "https://www.googleapis.com/auth/gmail.modify";

export function gmailScopes() {
  const scopes = ["openid", "email", "profile", "https://www.googleapis.com/auth/gmail.send"];
  // Reading lead replies into the Inbox (and trashing ones deleted there) needs gmail.modify.
  if (env().GMAIL_REPLY_TRACKING) scopes.push(GMAIL_MODIFY);
  return scopes;
}

export function gmailRedirectUri() {
  return env().GOOGLE_OAUTH_REDIRECT_URI || `${env().APP_URL}/api/email-accounts/gmail/callback`;
}

export function gmailAuthUrl(state: string, clientId: string) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: gmailRedirectUri(),
    response_type: "code",
    scope: gmailScopes().join(" "),
    access_type: "offline",
    prompt: "consent", // guarantees a refresh token
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function tokenRequest(client: OAuthClient, body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, ...body }),
    cache: "no-store",
  });
  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    id_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new ProviderError(`Google OAuth: ${json.error_description ?? json.error ?? res.status}`, res.status >= 500, json.error);
  }
  return json;
}

export async function exchangeGmailCode(code: string, client: OAuthClient) {
  const t = await tokenRequest(client, { code, grant_type: "authorization_code", redirect_uri: gmailRedirectUri() });
  if (!t.refresh_token) throw new HttpError(400, "Google did not return a refresh token. Remove the app's access in your Google account and connect again.");
  const profile = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${t.access_token}` },
  }).then((r) => r.json() as Promise<{ email?: string; name?: string; email_verified?: boolean }>);
  if (!profile.email) throw new HttpError(400, "Could not read the Google account's email address");
  const creds: GmailCredentials = {
    refreshToken: t.refresh_token,
    accessToken: t.access_token,
    expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000,
    scope: t.scope,
    client,
  };
  return { email: profile.email.toLowerCase(), name: profile.name, creds };
}

/** Accounts connected before keys moved into the app: use the key that would apply to the account's owner. */
async function accountOAuthClient(accountId: string): Promise<OAuthClient> {
  const a = await EmailAccount.findById(accountId).select("createdBy").lean();
  const c = await resolveCredential("google_oauth", await keyUserById(a?.createdBy ? String(a.createdBy) : null));
  if (!c) throw new ProviderError("Google OAuth client isn't set up — add it under Keys & Credentials", false);
  return { clientId: c.values.clientId, clientSecret: c.values.clientSecret };
}

export async function gmailAccessToken(accountId: string, creds: GmailCredentials, force = false) {
  if (!force && creds.accessToken && creds.expiresAt && creds.expiresAt - 60_000 > Date.now()) return creds.accessToken;
  try {
    const client = creds.client ?? (await accountOAuthClient(accountId));
    const t = await tokenRequest(client, { refresh_token: creds.refreshToken, grant_type: "refresh_token" });
    const next: GmailCredentials = { ...creds, accessToken: t.access_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 };
    await EmailAccount.updateOne({ _id: accountId }, { $set: { credentials: encryptJSON(next), status: "CONNECTED" }, $unset: { lastError: 1 } });
    return next.accessToken!;
  } catch (e) {
    if (e instanceof ProviderError && e.code === "invalid_grant") {
      await EmailAccount.updateOne({ _id: accountId }, { $set: { status: "ERROR", lastError: "Google access was revoked — reconnect this account." } });
      throw new ProviderError("Gmail access revoked — reconnect the account", false, "invalid_grant");
    }
    throw e;
  }
}

function mailOptions(m: OutgoingEmail) {
  return {
    from: m.from.name ? { name: m.from.name, address: m.from.email } : m.from.email,
    to: m.to,
    cc: m.cc?.length ? m.cc : undefined,
    bcc: m.bcc?.length ? m.bcc : undefined,
    replyTo: m.replyTo,
    subject: m.subject,
    html: m.html,
    text: m.text,
    headers: m.headers,
    messageId: m.messageId,
    attachments: m.attachments,
  };
}

async function buildMime(m: OutgoingEmail): Promise<Buffer> {
  const composer = new MailComposer(mailOptions(m));
  const node = composer.compile();
  // The Gmail API reads Bcc from the message itself (and strips the header before delivery).
  (node as unknown as { keepBcc: boolean }).keepBcc = true;
  return new Promise((resolve, reject) => node.build((err, msg) => (err ? reject(err) : resolve(msg))));
}

async function sendViaGmail(accountId: string, creds: GmailCredentials, m: OutgoingEmail): Promise<SendResult> {
  const raw = (await buildMime(m)).toString("base64url");
  const attempt = async (token: string) =>
    fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(m.threadId ? { raw, threadId: m.threadId } : { raw }),
      cache: "no-store",
    });
  let res = await attempt(await gmailAccessToken(accountId, creds));
  if (res.status === 401) res = await attempt(await gmailAccessToken(accountId, creds, true));
  const json = (await res.json().catch(() => ({}))) as { id?: string; threadId?: string; error?: { message?: string; code?: number } };
  if (!res.ok || !json.id) {
    // 429 = user rate / daily quota; 5xx = transient. Both retryable later, never hammered.
    throw new ProviderError(`Gmail: ${json.error?.message ?? res.statusText}`, res.status === 429 || res.status >= 500, res.status);
  }
  return { providerMessageId: json.id, threadId: json.threadId };
}

// ─── SMTP ──────────────────────────────────────────────────────────────────

const transports = new Map<string, { t: Transporter; key: string }>();

function smtpTransport(accountId: string, c: SmtpCredentials) {
  const key = `${c.host}:${c.port}:${c.username}:${c.secure}`;
  const hit = transports.get(accountId);
  if (hit && hit.key === key) return hit.t;
  hit?.t.close();
  const t = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: { user: c.username, pass: c.password },
    pool: true,
    maxConnections: 2,
    connectionTimeout: 15_000,
    requireTLS: !c.secure,
  });
  transports.set(accountId, { t, key });
  return t;
}

export async function verifySmtp(c: SmtpCredentials) {
  const t = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: { user: c.username, pass: c.password },
    connectionTimeout: 15_000,
    requireTLS: !c.secure,
  });
  try {
    await t.verify();
  } catch (e) {
    throw new HttpError(400, `SMTP connection failed: ${(e as Error).message}`);
  } finally {
    t.close();
  }
}

async function sendViaSmtp(accountId: string, c: SmtpCredentials, m: OutgoingEmail): Promise<SendResult> {
  try {
    const info = await smtpTransport(accountId, c).sendMail(mailOptions(m));
    if (info.rejected?.length) throw new ProviderError(`Recipient rejected: ${info.rejected.join(", ")}`, false);
    return { providerMessageId: info.messageId };
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    const err = e as { responseCode?: number; code?: string; message: string };
    const retryable = (err.responseCode ?? 0) >= 400 && (err.responseCode ?? 0) < 500 ? true : ["ECONNECTION", "ETIMEDOUT", "ESOCKET"].includes(err.code ?? "");
    throw new ProviderError(`SMTP: ${err.message}`, retryable, err.responseCode ?? err.code);
  }
}

// ─── Public API ────────────────────────────────────────────────────────────

export async function sendEmail(accountId: string, m: OutgoingEmail): Promise<SendResult> {
  const account = await EmailAccount.findById(accountId).select("+credentials").lean();
  if (!account) throw new ProviderError("Email account not found", false);
  if (!account.active) throw new ProviderError("Email account is disabled", false);
  if (account.type === "GMAIL") return sendViaGmail(accountId, decryptJSON<GmailCredentials>(account.credentials), m);
  return sendViaSmtp(accountId, decryptJSON<SmtpCredentials>(account.credentials), m);
}

/** Returns true if anyone other than the sender has written in this Gmail thread. */
export async function gmailThreadHasReply(accountId: string, threadId: string): Promise<boolean> {
  const account = await EmailAccount.findById(accountId).select("+credentials email type").lean();
  if (!account || account.type !== "GMAIL") return false;
  const creds = decryptJSON<GmailCredentials>(account.credentials);
  if (!creds.scope?.includes("gmail.metadata") && !creds.scope?.includes(GMAIL_MODIFY)) return false;
  const token = await gmailAccessToken(accountId, creds);
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=From`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
  );
  if (!res.ok) return false;
  const t = (await res.json()) as { messages?: { payload?: { headers?: { name: string; value: string }[] } }[] };
  return (t.messages ?? []).some((msg) => {
    const from = msg.payload?.headers?.find((h) => h.name.toLowerCase() === "from")?.value?.toLowerCase() ?? "";
    return from && !from.includes(account.email);
  });
}
