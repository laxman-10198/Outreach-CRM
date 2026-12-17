import { whatsappAccountSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { accountFilter, annotateAccounts, assertCanManageAccount } from "@/server/lib/accounts";
import { encrypt } from "@/server/lib/crypto";
import { WhatsappAccount } from "@/server/models";
import { usedToday } from "@/server/services/quota.service";
import { verifyWhatsappNumber } from "@/server/services/whatsapp.service";

export const GET = authed({}, async ({ user }) => {
  const items = await annotateAccounts(await WhatsappAccount.find(await accountFilter(user)).sort({ createdAt: 1 }).lean(), user);
  return { items: await Promise.all(items.map(async (a) => ({ ...a, sentToday: await usedToday("wa", String(a._id)).catch(() => 0) }))) };
});

export const POST = authed({ feature: "whatsapp", notForSuperAdmin: "Each company connects its own senders. The Super Admin doesn't add any.", rateLimit: { limit: 10, windowSec: 300 } }, async ({ req, user }) => {
  const b = await parseBody(req, whatsappAccountSchema);
  const existing = await WhatsappAccount.findOne({ phoneNumberId: b.phoneNumberId }).select("createdBy").lean();
  if (existing) assertCanManageAccount(user, existing); // another user's number — don't take it over
  const info = await verifyWhatsappNumber(b.phoneNumberId, b.accessToken);
  const a = await WhatsappAccount.findOneAndUpdate(
    { phoneNumberId: b.phoneNumberId },
    {
      $set: {
        name: b.name || info.verified_name,
        wabaId: b.wabaId,
        displayPhone: b.displayPhone || info.display_phone_number,
        accessToken: encrypt(b.accessToken),
        dailyLimit: b.dailyLimit,
        status: "CONNECTED",
        active: true,
      },
      $setOnInsert: { createdBy: user.id, company: user.company, assignedUser: user.role === "USER" ? user.id : null },
      $unset: { lastError: 1 },
    },
    { upsert: true, new: true },
  ).lean();
  await audit(req, user.id, "whatsapp_account.connected", "whatsappAccount", String(a._id), { phoneNumberId: b.phoneNumberId });
  return { id: String(a._id) };
});
