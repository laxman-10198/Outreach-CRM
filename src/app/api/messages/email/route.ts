import { sendEmailSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { queueDirectEmail } from "@/server/services/direct-send.service";

/** One-to-one email (now or scheduled). Goes through the queue so retries, quotas and opt-out checks apply. */
export const POST = authed({ feature: "email", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user }) => {
  return queueDirectEmail(user, await parseBody(req, sendEmailSchema));
});
