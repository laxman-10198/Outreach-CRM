import { z } from "zod";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { conflict, notFound } from "@/server/lib/errors";
import { Campaign, WhatsappAccount } from "@/server/models";

const body = z.object({ name: z.string().trim().min(1).max(100).optional(), dailyLimit: z.coerce.number().int().min(1).max(100000).optional(), active: z.boolean().optional() });

export const PATCH = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ req, user, params }) => {
  const b = await parseBody(req, body);
  const a = await WhatsappAccount.findByIdAndUpdate(params.id, { $set: b }).lean();
  if (!a) throw notFound();
  await audit(req, user.id, "whatsapp_account.update", "whatsappAccount", params.id, b);
  return { ok: true };
});

export const DELETE = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ req, user, params }) => {
  if (await Campaign.exists({ whatsappAccount: params.id, status: { $in: ["RUNNING", "SCHEDULED", "PAUSED"] } })) {
    throw conflict("This number is used by an active campaign. Stop the campaign first.");
  }
  const a = await WhatsappAccount.findByIdAndDelete(params.id).lean();
  if (!a) throw notFound();
  await audit(req, user.id, "whatsapp_account.delete", "whatsappAccount", params.id, { phoneNumberId: a.phoneNumberId });
  return { ok: true };
});
