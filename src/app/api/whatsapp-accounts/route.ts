import { whatsappAccountSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { annotateAccounts, assertCanManageAccount, whatsappAccountFilter } from "@/server/lib/accounts";
import { isAdmin } from "@/server/lib/auth";
import { encrypt } from "@/server/lib/crypto";
import { WhatsappAccount } from "@/server/models";
import { usedToday } from "@/server/services/quota.service";
import { verifyWhatsappNumber } from "@/server/services/whatsapp.service";
import { assignmentsByNumber } from "@/server/services/wa-assignment.service";

/** Admins: every company number with the employees on it. Employees: only the number assigned to them. */
export const GET = authed({}, async ({ user }) => {
  const rows = await WhatsappAccount.find(await whatsappAccountFilter(user)).select("-assignedUser -access -allowedUsers").sort({ createdAt: 1, _id: 1 }).lean();
  const items = await annotateAccounts(rows, user);
  const onNumber = isAdmin(user) ? await assignmentsByNumber(rows.map((a) => a._id)) : null;
  return {
    items: await Promise.all(
      items.map(async (a) => ({
        ...a,
        assignedToMe: !isAdmin(user),
        ...(onNumber ? { employees: onNumber.get(String(a._id)) ?? [] } : {}),
        sentToday: await usedToday("wa", String(a._id)).catch(() => 0),
      })),
    ),
  };
});

/** Company Admin only: numbers are company numbers, shared with employees through assignments. */
export const POST = authed({ role: "COMPANY_ADMIN", notForSuperAdmin: "Each company connects its own senders. The Super Admin doesn't add any.", rateLimit: { limit: 10, windowSec: 300 } }, async ({ req, user }) => {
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
      $setOnInsert: { createdBy: user.id, company: user.company },
      $unset: { lastError: 1 },
    },
    { upsert: true, new: true },
  ).lean();
  await audit(req, user.id, "whatsapp_account.connected", "whatsappAccount", String(a._id), { phoneNumberId: b.phoneNumberId });
  return { id: String(a._id) };
});
