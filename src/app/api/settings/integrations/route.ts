import { authed } from "@/server/lib/api";
import { env, integrationStatus } from "@/server/lib/env";

/** Booleans only — which integrations are configured. Secrets never leave the server. */
export const GET = authed({ role: "SUPER_ADMIN" }, async () => ({
  ...integrationStatus(),
  gmailReplyTracking: env().GMAIL_REPLY_TRACKING,
  webhookUrls: {
    whatsapp: `${env().APP_URL}/api/webhooks/whatsapp`,
    email: `${env().APP_URL}/api/webhooks/email`,
    gmailRedirect: env().GOOGLE_OAUTH_REDIRECT_URI || `${env().APP_URL}/api/email-accounts/gmail/callback`,
  },
}));
