import { authed } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { Invoice } from "@/server/models";
import { invoiceFor, markInvoicePaid } from "@/server/services/billing.service";
import { createOrder, paymentsTestMode } from "@/server/services/razorpay.service";

/** Company Admin: start paying a bill. Returns a Razorpay order for Checkout (or, in development without keys, pays it at once). */
export const POST = authed<{ id: string }>({ role: "COMPANY_ADMIN", rateLimit: { limit: 20, windowSec: 60 } }, async ({ req, user, params }) => {
  if (user.role === "SUPER_ADMIN") throw badRequest("The company pays its bill. To record a payment you received, use Mark paid.");
  const inv = await invoiceFor(user, params.id);
  if (inv.status !== "UNPAID") throw badRequest("This invoice is already settled.");
  if (await paymentsTestMode()) {
    await markInvoicePaid(inv._id, { method: "test", reference: `TEST-${Date.now()}`, note: "Simulated payment (development, no Razorpay keys)" });
    await audit(req, user.id, "billing.invoice_paid_test", "invoice", String(inv._id), { number: inv.number });
    return { testMode: true, paid: true };
  }
  const order = await createOrder(inv.totalPaise, inv.number, { invoiceId: String(inv._id), invoiceNumber: inv.number });
  await Invoice.updateOne({ _id: inv._id, status: "UNPAID" }, { $set: { "payment.razorpayOrderId": order.orderId } });
  return {
    keyId: order.keyId,
    orderId: order.orderId,
    amountPaise: inv.totalPaise,
    number: inv.number,
    brand: (inv.seller as { brand?: string } | undefined)?.brand ?? "Laximo Lead CRM",
    prefill: { name: user.name, email: user.email },
  };
});
