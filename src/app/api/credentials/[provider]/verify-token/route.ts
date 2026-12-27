import { authed } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { notFound } from "@/server/lib/errors";
import { regenerateWhatsappVerifyToken } from "@/server/services/credential.service";

/** Super Admin: generate and save a new 32-character WhatsApp webhook verify token. Returns it once, in full. */
export const POST = authed<{ provider: string }>({ role: "SUPER_ADMIN", rateLimit: { limit: 10, windowSec: 300 } }, async ({ req, user, params }) => {
  if (params.provider !== "whatsapp_webhook") throw notFound("Only the WhatsApp webhook has a generated token");
  const token = await regenerateWhatsappVerifyToken(user);
  await audit(req, user.id, "credential.token_generated", "credential", "whatsapp_webhook", { scope: "PLATFORM" });
  return { token };
});
