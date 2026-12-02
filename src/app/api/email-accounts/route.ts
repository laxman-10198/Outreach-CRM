import { smtpAccountSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { encryptJSON } from "@/server/lib/crypto";
import { EmailAccount } from "@/server/models";
import { verifySmtp, type SmtpCredentials } from "@/server/services/email.service";
import { usedToday } from "@/server/services/quota.service";

export const GET = authed({}, async () => {
  const items = await EmailAccount.find().sort({ createdAt: 1 }).lean();
  const withUsage = await Promise.all(
    items.map(async (a) => ({ ...a, sentToday: await usedToday("email", String(a._id)).catch(() => 0) })),
  );
  return { items: withUsage };
});

/** Custom-domain email via SMTP (Google Workspace, Microsoft 365, Zoho, SES, SendGrid, Mailgun…). */
export const POST = authed({ role: "SUPER_ADMIN", rateLimit: { limit: 10, windowSec: 300 } }, async ({ req, user }) => {
  const b = await parseBody(req, smtpAccountSchema);
  const creds: SmtpCredentials = { host: b.host, port: b.port, secure: b.secure, username: b.username, password: b.password };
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
        createdBy: user.id,
      },
      $unset: { lastError: 1 },
    },
    { upsert: true, new: true },
  ).lean();
  await audit(req, user.id, "email_account.smtp_connected", "emailAccount", String(account._id), { email: account.email, host: b.host });
  return { id: String(account._id) };
});
