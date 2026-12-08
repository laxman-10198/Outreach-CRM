"use client";

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => {
      open: () => void;
      on: (
        e: string,
        cb: (r: { error?: { description?: string } }) => void,
      ) => void;
    };
  }
}

/** Loads Razorpay Checkout (once) so `new window.Razorpay(...)` can open the payment window. */
export function loadCheckout() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () =>
      reject(
        new Error(
          "Couldn't load Razorpay. Check your connection and try again.",
        ),
      );
    document.body.appendChild(s);
  });
}
