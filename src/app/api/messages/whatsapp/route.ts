import { sendWhatsappSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { queueDirectWhatsapp } from "@/server/services/direct-send.service";

export const POST = authed({ feature: "whatsapp", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user }) => {
  return queueDirectWhatsapp(user, await parseBody(req, sendWhatsappSchema));
});
