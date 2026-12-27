import { authed } from "@/server/lib/api";
import { isSuperAdmin } from "@/server/lib/auth";
import { env } from "@/server/lib/env";
import { resolveCredential } from "@/server/services/credential.service";
import { systemEmailProvider } from "@/server/services/mail.service";

/**
 * Super Admin: which system services are configured (booleans only — secrets never leave the server).
 * Both: the URLs to register with Google / Meta / email providers (the Super Admin registers the WhatsApp one).
 */
export const GET = authed({ role: "COMPANY_ADMIN" }, async ({ user }) => {
  const webhookUrls = {
    whatsapp: `${env().APP_URL}/api/webhooks/whatsapp`,
    email: `${env().APP_URL}/api/webhooks/email`,
    gmailRedirect: env().GOOGLE_OAUTH_REDIRECT_URI || `${env().APP_URL}/api/email-accounts/gmail/callback`,
  };
  if (!isSuperAdmin(user)) return { webhookUrls };
  return {
    webhookUrls,
    googlePlaces: Boolean(await resolveCredential("google_places")),
    passwordResetEmail: Boolean((await systemEmailProvider()).provider),
    emailEnrichment: env().ENABLE_EMAIL_ENRICHMENT,
    gmailReplyTracking: env().GMAIL_REPLY_TRACKING,
  };
});
