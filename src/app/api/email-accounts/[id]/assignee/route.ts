import { accountAssigneeSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { assignMailbox } from "@/server/services/mailbox-assignment.service";

/**
 * Company Admin: give this mailbox to one employee, or take it away (`userId: null`).
 * 409 if the employee already has another mailbox (send `move: true`) or the mailbox belongs to someone else (`replace: true`).
 */
export const PUT = authed<{ id: string }>({ role: "COMPANY_ADMIN", rateLimit: { limit: 60, windowSec: 60 } }, async ({ req, user, params }) => {
  const b = await parseBody(req, accountAssigneeSchema);
  const r = await assignMailbox(user, params.id, b.userId, { move: b.move, replace: b.replace });
  await audit(req, user.id, b.userId ? "email_account.assign" : "email_account.unassign", "emailAccount", params.id, { from: r.previous, to: r.userId });
  return { ok: true, ...r };
});
