import { waNumberEmployeeSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { assignNumber } from "@/server/services/wa-assignment.service";

/**
 * Company Admin: put an employee on this number. Many employees can share a number, but each employee has only one:
 * if they already have another, this is refused (409) unless `move: true`, which ends the old assignment first.
 */
export const POST = authed<{ id: string }>({ role: "COMPANY_ADMIN", rateLimit: { limit: 60, windowSec: 60 } }, async ({ req, user, params }) => {
  const b = await parseBody(req, waNumberEmployeeSchema);
  const r = await assignNumber(user, params.id, b.userId, { move: b.move, replace: b.replace });
  await audit(req, user.id, r.previousAccountId ? "whatsapp_number.move" : "whatsapp_number.assign", "whatsappAccount", params.id, { userId: b.userId, from: r.previousAccountId });
  return { ok: true, ...r };
});
