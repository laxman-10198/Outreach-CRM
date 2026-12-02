import { authed } from "@/server/lib/api";
import { env } from "@/server/lib/env";
import { resolveCredential } from "@/server/services/credential.service";

/** Booleans only — which integrations are configured (platform keys or .env). Secrets never leave the server. */
export const GET = authed({ role: "SUPER_ADMIN" }, async () => {
  const [places, oauth, wa, email] = await Promise.all(
    (["google_places", "google_oauth", "whatsapp_webhook", "email_webhook"] as const).map((p) => resolveCredential(p)),
  );
  return {
    googlePlaces: Boolean(places),
    gmailOAuth: Boolean(oauth),
    whatsappWebhook: Boolean(wa),
    emailWebhook: Boolean(email),
    emailEnrichment: env().ENABLE_EMAIL_ENRICHMENT,
    gmailReplyTracking: env().GMAIL_REPLY_TRACKING,
    webhookUrls: {
      whatsapp: `${env().APP_URL}/api/webhooks/whatsapp`,
      email: `${env().APP_URL}/api/webhooks/email`,
      gmailRedirect: env().GOOGLE_OAUTH_REDIRECT_URI || `${env().APP_URL}/api/email-accounts/gmail/callback`,
    },
  };
});
