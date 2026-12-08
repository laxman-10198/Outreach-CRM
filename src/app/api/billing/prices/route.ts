import { authed } from "@/server/lib/api";
import { billingSettings, currentPrices } from "@/server/services/billing.service";

/** Current prices (paise). Super Admin only: companies don't see the price list. */
export const GET = authed({ role: "SUPER_ADMIN" }, async () => {
  const s = await billingSettings();
  return { prices: await currentPrices(), gstPercent: s.gstPercent };
});
