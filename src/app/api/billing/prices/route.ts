import { authed } from "@/server/lib/api";
import { billingSettings, currentPrices } from "@/server/services/billing.service";

/** Current prices (paise), so pages can say what an action costs. Any signed-in user. */
export const GET = authed({}, async () => {
  const s = await billingSettings();
  return { prices: await currentPrices(), gstPercent: s.gstPercent };
});
