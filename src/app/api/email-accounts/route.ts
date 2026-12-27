import { smtpAccountSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { accountFilter, annotateAccounts, assertCanManageAccount } from "@/server/lib/accounts";
import { isAdmin } from "@/server/lib/auth";
import { ownMailboxSet } from "@/server/services/mailbox-assignment.service";
import { encryptJSON } from "@/server/lib/crypto";
import { EmailAccount } from "@/server/models";
import { verifySmtp, type SmtpCredentials } from "@/server/services/email.service";
import { imapHostFor, verifyImap } from "@/server/services/inbox.service";
import { usedToday } from "@/server/services/quota.service";

/** Admins: every company mailbox with its employee. Employees: only the mailbox assigned to them. */
export const GET = authed({}, async ({ user }) => {
  const rows = await EmailAccount.find(await accountFilter(user)).select("-access -allowedUsers").sort({ createdAt: 1 }).populate("assignedUser", "name").lean();
  const items = await annotateAccounts(rows, user);
  const withUsage = await Promise.all(
    items.map(async ({ assignedUser, ...a }) => {
      const u = assignedUser as unknown as { _id: unknown; name: string } | null;
      return {
        ...a,
        assignee: u ? { id: String(u._id), name: u.name } : null,
        assignedToMe: !isAdmin(user),
        sentToday: await usedToday("email", String(a._id)).catch(() => 0),
      };
    }),
  );
  return { items: withUsage };
});

/** Custom-domain email via SMTP (Google Workspace, Microsoft 365, Zoho, SES, SendGrid, Mailgun…). */
export const POST = authed({ feature: "email", notForSuperAdmin: "Each company connects its own senders. The Super Admin doesn't add any.", rateLimit: { limit: 10, windowSec: 300 } }, async ({ req, user }) => {
  const b = await parseBody(req, smtpAccountSchema);
  const creds: SmtpCredentials = { host: b.host, port: b.port, secure: b.secure, username: b.username, password: b.password, imapHost: b.imapHost, imapPort: b.imapPort };
  const existing = await EmailAccount.findOne({ email: b.email.toLowerCase() }).select("createdBy").lean();
  if (existing) assertCanManageAccount(user, existing); // someone else's sender — don't take it over
  const own = await ownMailboxSet(user, b.email.toLowerCase());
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
        ...own,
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
