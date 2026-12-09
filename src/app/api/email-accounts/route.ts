import { smtpAccountSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { accountFilter, annotateAccounts, assertCanManageAccount } from "@/server/lib/accounts";
import { encryptJSON } from "@/server/lib/crypto";
import { EmailAccount } from "@/server/models";
import { verifySmtp, type SmtpCredentials } from "@/server/services/email.service";
import { imapHostFor, verifyImap } from "@/server/services/inbox.service";
import { usedToday } from "@/server/services/quota.service";

export const GET = authed({}, async ({ user }) => {
  const items = await annotateAccounts(await EmailAccount.find(await accountFilter(user)).sort({ createdAt: 1 }).lean(), user);
  const withUsage = await Promise.all(
    items.map(async (a) => ({ ...a, sentToday: await usedToday("email", String(a._id)).catch(() => 0) })),
  );
  return { items: withUsage };
});

/** Custom-domain email via SMTP (Google Workspace, Microsoft 365, Zoho, SES, SendGrid, Mailgun…). */
export const POST = authed({ feature: "email", notForSuperAdmin: "Each company connects its own senders. The Super Admin doesn't add any.", rateLimit: { limit: 10, windowSec: 300 } }, async ({ req, user }) => {
  const b = await parseBody(req, smtpAccountSchema);
  const creds: SmtpCredentials = { host: b.host, port: b.port, secure: b.secure, username: b.username, password: b.password, imapHost: b.imapHost, imapPort: b.imapPort };
  const existing = await EmailAccount.findOne({ email: b.email.toLowerCase() }).select("createdBy").lean();
  if (existing) assertCanManageAccount(user, existing); // someone else's sender — don't take it over
  await verifySmtp(creds);
  const account = await EmailAccount.findOneAndUpdate(
    { email: b.email.toLowerCase() },
    {
      $set: {
        type: "SMTP",
        email: b.email.toLowerCase(),
        displayName: b.displayName,
        replyTo: b.replyTo,
        dailyLimit: b.dailyLimit,
        credentials: encryptJSON(creds),
        status: "CONNECTED",
        active: true,
        // Start reading replies afresh (the mailbox may have changed).
        "inbox.enabled": true,
      },
      $setOnInsert: { createdBy: user.id },
      $unset: { lastError: 1, "inbox.lastUid": 1, "inbox.uidValidity": 1, "inbox.error": 1 },
    },
    { upsert: true, new: true },
  ).lean();
  await audit(req, user.id, "email_account.smtp_connected", "emailAccount", String(account._id), { email: account.email, host: b.host });
  // Sending works; reading replies (IMAP) is checked too, but only warned about.
  const imapError = await verifyImap(creds);
  return { id: String(account._id), imapHost: b.imapHost || imapHostFor(b.host), imapError };
});
