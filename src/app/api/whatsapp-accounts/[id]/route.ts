import { z } from "zod";
import { waAutoReplySchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { assertCanManageAccount } from "@/server/lib/accounts";
import { audit } from "@/server/lib/audit";
import { conflict, notFound } from "@/server/lib/errors";
import { Campaign, WhatsappAccount } from "@/server/models";
import { endAssignmentsForNumber } from "@/server/services/wa-assignment.service";

const body = z.object({ name: z.string().trim().min(1).max(100).optional(), dailyLimit: z.coerce.number().int().min(1).max(100000).optional(), active: z.boolean().optional(), autoReply: waAutoReplySchema.optional() });

export const PATCH = authed<{ id: string }>({}, async ({ req, user, params }) => {
  const b = await parseBody(req, body);
  assertCanManageAccount(user, await WhatsappAccount.findById(params.id).select("createdBy").lean());
  const a = await WhatsappAccount.findByIdAndUpdate(params.id, { $set: b }).lean();
  if (!a) throw notFound();
  await audit(req, user.id, "whatsapp_account.update", "whatsappAccount", params.id, b);
  return { ok: true };
});

export const DELETE = authed<{ id: string }>({}, async ({ req, user, params }) => {
  assertCanManageAccount(user, await WhatsappAccount.findById(params.id).select("createdBy").lean());
  if (await Campaign.exists({ whatsappAccount: params.id, status: { $in: ["RUNNING", "SCHEDULED", "PAUSED"] } })) {
    throw conflict("This number is used by an active campaign. Stop the campaign first.");
  }
  const a = await WhatsappAccount.findByIdAndDelete(params.id).lean();
  if (!a) throw notFound();
  await endAssignmentsForNumber(a._id, user.id);
  await audit(req, user.id, "whatsapp_account.delete", "whatsappAccount", params.id, { phoneNumberId: a.phoneNumberId });
  return { ok: true };
});
