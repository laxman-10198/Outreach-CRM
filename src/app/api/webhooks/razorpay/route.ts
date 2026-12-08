import type { NextRequest } from "next/server";
import { connectDB } from "@/server/lib/db";
import { Invoice } from "@/server/models";
import { markInvoicePaid } from "@/server/services/billing.service";
import { verifyWebhookSignature } from "@/server/services/razorpay.service";

/**
 * Razorpay → Settings → Webhooks, event payment.captured (or order.paid), signed with the webhook secret
 * from Keys & Credentials → Razorpay. Marks the bill paid even if the browser closed before Checkout returned.
 */
export async function POST(req: NextRequest) {
  await connectDB();
  const raw = await req.text();
  if (!(await verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") ?? ""))) return new Response("Invalid signature", { status: 401 });
  let body: { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; status?: string; method?: string } } } };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid payload" }, { status: 422 });
  }
  const p = body.payload?.payment?.entity;
  if (!["payment.captured", "order.paid"].includes(body.event ?? "") || !p?.order_id || !p.id) return Response.json({ ok: true, ignored: true });
  const inv = await Invoice.findOne({ "payment.razorpayOrderId": p.order_id }).select("_id").lean();
  if (inv) await markInvoicePaid(inv._id, { method: p.method || "razorpay", razorpayOrderId: p.order_id, razorpayPaymentId: p.id });
  return Response.json({ ok: true });
}
