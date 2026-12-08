import { verifyPaymentSchema } from "@/lib/schemas";
import { open, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { clientIp, rateLimit } from "@/server/lib/rate-limit";
import { invoiceFromPayLink, markInvoicePaid } from "@/server/services/billing.service";
import { paymentMethod, verifyCheckoutSignature } from "@/server/services/razorpay.service";

/** Public: after Checkout on the email link, check Razorpay's signature and mark the bill paid. */
export const POST = open<{ token: string }>(async ({ req, params }) => {
  await rateLimit(`pay-verify:${clientIp(req.headers)}`, 15, 60);
  const { inv } = await invoiceFromPayLink(params.token);
  const b = await parseBody(req, verifyPaymentSchema);
  if (inv.status === "PAID") return { paid: true };
  if (inv.payment?.razorpayOrderId !== b.razorpay_order_id) throw badRequest("This payment is for a different order.");
  if (!(await verifyCheckoutSignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature))) throw badRequest("We couldn't confirm this payment. If money was taken, it will be matched automatically.");
  await markInvoicePaid(inv._id, { method: await paymentMethod(b.razorpay_payment_id), razorpayOrderId: b.razorpay_order_id, razorpayPaymentId: b.razorpay_payment_id });
  await audit(req, undefined, "billing.invoice_paid_link", "invoice", String(inv._id), { number: inv.number, paymentId: b.razorpay_payment_id });
  return { paid: true };
});
