import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError, ProviderError } from "../lib/errors";
import { resolveCredential } from "./credential.service";

/**
 * The Razorpay calls billing needs. Orders are created on the server and every payment is confirmed by
 * checking Razorpay's signature; nothing the browser says about a payment is trusted on its own.
 * Keys: Super Admin → Keys & Credentials → Razorpay.
 */
export async function razorpayKeys() {
  return (await resolveCredential("razorpay"))?.values ?? null;
}

/** Development without keys: payments are simulated so the flow can be tried. Never in production. */
export async function paymentsTestMode() {
  return !(await razorpayKeys()) && process.env.NODE_ENV !== "production";
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const hmac = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest("hex");

export async function createOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  const keys = await razorpayKeys();
  if (!keys) throw new HttpError(503, "Online payment isn't set up yet. Please contact the Super Admin.");
  let res: Response;
  try {
    res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}` },
      body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt: receipt.slice(0, 40), notes }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ProviderError("Couldn't reach Razorpay. Please try again.", true, 503);
  }
  const body = (await res.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
  if (!res.ok || !body.id) {
    console.error("[razorpay] order failed", res.status, body.error?.description);
    throw new ProviderError(`Razorpay couldn't start this payment${body.error?.description ? `: ${body.error.description}` : ""}.`, false, 502);
  }
  return { orderId: body.id, keyId: keys.keyId };
}

/** Checkout success: signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export async function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string) {
  const keys = await razorpayKeys();
  return Boolean(keys) && safeEqual(hmac(keys!.keySecret, `${orderId}|${paymentId}`), signature);
}

/** Webhooks: signature = HMAC_SHA256(raw body, webhook secret). */
export async function verifyWebhookSignature(rawBody: string, signature: string) {
  const secret = (await razorpayKeys())?.webhookSecret;
  return Boolean(secret) && safeEqual(hmac(secret!, rawBody), signature);
}

/** How the payment was made (upi, card, netbanking, wallet…), for the invoice. Best effort: "razorpay" if unknown. */
export async function paymentMethod(paymentId: string) {
  const keys = await razorpayKeys();
  if (!keys) return "razorpay";
  try {
    const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}` },
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { method?: string };
    return res.ok && body.method ? body.method : "razorpay";
  } catch {
    return "razorpay";
  }
}
