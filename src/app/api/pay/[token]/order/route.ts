import { open } from "@/server/lib/api";
import { badRequest } from "@/server/lib/errors";
import { clientIp, rateLimit } from "@/server/lib/rate-limit";
import { Invoice } from "@/server/models";
import { invoiceFromPayLink, markInvoicePaid } from "@/server/services/billing.service";
import { createOrder, paymentsTestMode } from "@/server/services/razorpay.service";

/** Public: start paying from the email link. Same Razorpay order flow as Billing; the payment is checked on the server. */
export const POST = open<{ token: string }>(async ({ req, params }) => {
  await rateLimit(`pay-order:${clientIp(req.headers)}`, 15, 60);
  const { inv } = await invoiceFromPayLink(params.token);
  if (inv.status !== "UNPAID") throw badRequest(inv.status === "PAID" ? "This bill is already paid. Thank you!" : "This bill was cancelled.");
  if (await paymentsTestMode()) {
    await markInvoicePaid(inv._id, { method: "test", reference: `TEST-${Date.now()}`, note: "Simulated payment from the email link (development)" });
    return { testMode: true, paid: true };
  }
  const order = await createOrder(inv.totalPaise, inv.number, { invoiceId: String(inv._id), invoiceNumber: inv.number, via: "email-link" });
  await Invoice.updateOne({ _id: inv._id, status: "UNPAID" }, { $set: { "payment.razorpayOrderId": order.orderId } });
  return {
    keyId: order.keyId,
    orderId: order.orderId,
    amountPaise: inv.totalPaise,
    number: inv.number,
    brand: (inv.seller as { brand?: string } | undefined)?.brand ?? "Laximo Lead CRM",
    prefill: { name: inv.buyer?.name ?? "", email: inv.buyer?.email ?? "" },
  };
});
