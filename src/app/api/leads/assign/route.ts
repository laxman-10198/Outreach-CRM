import { leadAssignSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { assignLeads } from "@/server/services/assignment.service";

/** Assign / reassign leads to one employee, or round-robin across several. Admins only. */
export const POST = authed({ role: "COMPANY_ADMIN", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user }) => {
  const b = await parseBody(req, leadAssignSchema);
  return assignLeads(req, user, b);
});
