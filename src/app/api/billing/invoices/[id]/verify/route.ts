import { verifyPaymentSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { invoiceFor, markInvoicePaid } from "@/server/services/billing.service";
import { paymentMethod, verifyCheckoutSignature } from "@/server/services/razorpay.service";

/** After Razorpay Checkout succeeds: check its signature, then mark the bill paid. */
export const POST = authed<{ id: string }>({ role: "COMPANY_ADMIN", rateLimit: { limit: 20, windowSec: 60 } }, async ({ req, user, params }) => {
  const inv = await invoiceFor(user, params.id);
  const b = await parseBody(req, verifyPaymentSchema);
  if (inv.status === "PAID") return { paid: true };
  if (inv.payment?.razorpayOrderId !== b.razorpay_order_id) throw badRequest("This payment is for a different order.");
  if (!(await verifyCheckoutSignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature))) throw badRequest("We couldn't confirm this payment. If money was taken, it will be matched automatically.");
  await markInvoicePaid(inv._id, { method: await paymentMethod(b.razorpay_payment_id), razorpayOrderId: b.razorpay_order_id, razorpayPaymentId: b.razorpay_payment_id });
  await audit(req, user.id, "billing.invoice_paid", "invoice", String(inv._id), { number: inv.number, paymentId: b.razorpay_payment_id });
  return { paid: true };
});
