import { emailAccountUpdateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { assertCanManageAccount } from "@/server/lib/accounts";
import { audit } from "@/server/lib/audit";
import { conflict, notFound } from "@/server/lib/errors";
import { Campaign, EmailAccount } from "@/server/models";

export const PATCH = authed<{ id: string }>({}, async ({ req, user, params }) => {
  const { inboxEnabled, inboxScope, ...b } = await parseBody(req, emailAccountUpdateSchema);
  assertCanManageAccount(user, await EmailAccount.findById(params.id).select("createdBy").lean());
  const set: Record<string, unknown> = { ...b };
  if (inboxEnabled !== undefined) set["inbox.enabled"] = inboxEnabled;
  if (inboxScope !== undefined) set["inbox.scope"] = inboxScope;
  const a = await EmailAccount.findByIdAndUpdate(params.id, { $set: set }, { returnDocument: "after" }).lean();
  if (!a) throw notFound();
  await audit(req, user.id, "email_account.update", "emailAccount", params.id, set);
  return { ok: true };
});

export const DELETE = authed<{ id: string }>({}, async ({ req, user, params }) => {
  assertCanManageAccount(user, await EmailAccount.findById(params.id).select("createdBy").lean());
  if (await Campaign.exists({ emailAccount: params.id, status: { $in: ["RUNNING", "SCHEDULED", "PAUSED"] } })) {
    throw conflict("This account is used by an active campaign. Stop the campaign first.");
  }
  const a = await EmailAccount.findByIdAndDelete(params.id).lean();
  if (!a) throw notFound();
  await audit(req, user.id, "email_account.delete", "emailAccount", params.id, { email: a.email });
  return { ok: true };
});
