import { authed } from "@/server/lib/api";
import { badRequest } from "@/server/lib/errors";
import { invoiceFor, payLink } from "@/server/services/billing.service";

/** A fresh "pay without signing in" link for an unpaid bill, to share by WhatsApp or email. */
export const GET = authed<{ id: string }>({ role: "COMPANY_ADMIN" }, async ({ user, params }) => {
  const inv = await invoiceFor(user, params.id);
  if (inv.status !== "UNPAID") throw badRequest("Only an unpaid bill has a payment link.");
  return payLink(inv._id);
});
