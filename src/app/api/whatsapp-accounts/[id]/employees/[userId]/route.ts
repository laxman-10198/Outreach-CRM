import { authed } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { removeAssignment } from "@/server/services/wa-assignment.service";

/** Company Admin: take this number away from an employee. Their chats on it stay theirs. */
export const DELETE = authed<{ id: string; userId: string }>({ role: "COMPANY_ADMIN", rateLimit: { limit: 60, windowSec: 60 } }, async ({ req, user, params }) => {
  await removeAssignment(user, params.id, params.userId);
  await audit(req, user.id, "whatsapp_number.unassign", "whatsappAccount", params.id, { userId: params.userId });
  return { ok: true };
});
