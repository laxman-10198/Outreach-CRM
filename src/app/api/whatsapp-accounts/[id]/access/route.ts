import { accountAccessSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { accountAccessUpdate } from "@/server/lib/accounts";
import { audit } from "@/server/lib/audit";
import { notFound } from "@/server/lib/errors";
import { WhatsappAccount } from "@/server/models";

/** Company Admin: choose which employees may use this sender — everyone, or only those picked. */
export const PUT = authed<{ id: string }>({ role: "COMPANY_ADMIN" }, async ({ req, user, params }) => {
  const b = await parseBody(req, accountAccessSchema);
  const account = await WhatsappAccount.findById(params.id).select("createdBy").lean().catch(() => null);
  const set = await accountAccessUpdate(user, account, b);
  if (!(await WhatsappAccount.updateOne({ _id: params.id }, { $set: set })).matchedCount) throw notFound();
  await audit(req, user.id, "whatsapp_account.access", "whatsappAccount", params.id, { access: set.access, users: set.allowedUsers.length });
  return { ok: true };
});
