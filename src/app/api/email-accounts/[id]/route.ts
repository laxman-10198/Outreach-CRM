import { emailAccountUpdateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { conflict, notFound } from "@/server/lib/errors";
import { Campaign, EmailAccount } from "@/server/models";

export const PATCH = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ req, user, params }) => {
  const b = await parseBody(req, emailAccountUpdateSchema);
  const a = await EmailAccount.findByIdAndUpdate(params.id, { $set: b }, { new: true }).lean();
  if (!a) throw notFound();
  await audit(req, user.id, "email_account.update", "emailAccount", params.id, b);
  return { ok: true };
});

export const DELETE = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ req, user, params }) => {
  if (await Campaign.exists({ emailAccount: params.id, status: { $in: ["RUNNING", "SCHEDULED", "PAUSED"] } })) {
    throw conflict("This account is used by an active campaign. Stop the campaign first.");
  }
  const a = await EmailAccount.findByIdAndDelete(params.id).lean();
  if (!a) throw notFound();
  await audit(req, user.id, "email_account.delete", "emailAccount", params.id, { email: a.email });
  return { ok: true };
});
