import { authed } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { conflict, notFound } from "@/server/lib/errors";
import { canSee } from "@/server/lib/scope";
import { Campaign, CampaignMessage } from "@/server/models";
import { campaignStats } from "@/server/services/campaign.service";

export const GET = authed<{ id: string }>({ feature: "campaigns" }, async ({ user, params }) => {
  const c = await Campaign.findById(params.id)
    .populate("template", "name subject waName")
    .populate("emailAccount", "email displayName")
    .populate("whatsappAccount", "name displayPhone")
    .populate("createdBy", "name")
    .lean();
  if (!c || !canSee(user, (c.createdBy as { _id?: unknown } | null)?._id)) throw notFound("Campaign not found");
  const stats = (await campaignStats([c._id])).get(String(c._id));
  return { campaign: { ...c, stats } };
});

export const DELETE = authed<{ id: string }>({ feature: "campaigns" }, async ({ req, user, params }) => {
  const c = await Campaign.findById(params.id).lean();
  if (!c || !canSee(user, c.createdBy)) throw notFound("Campaign not found");
  if (["RUNNING", "SCHEDULED"].includes(c.status)) throw conflict("Stop the campaign before deleting it");
  await CampaignMessage.deleteMany({ campaign: c._id, sentAt: null });
  await Campaign.deleteOne({ _id: c._id });
  await audit(req, user.id, "campaign.delete", "campaign", params.id, { name: c.name });
  return { ok: true };
});
