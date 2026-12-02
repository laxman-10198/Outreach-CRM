import { z } from "zod";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { notFound } from "@/server/lib/errors";
import { canSee } from "@/server/lib/scope";
import { Campaign } from "@/server/models";
import { pauseCampaign, resumeCampaign, retryFailed, startCampaign, stopCampaign } from "@/server/services/campaign.service";

const body = z.object({
  action: z.enum(["start", "pause", "resume", "stop", "retry"]),
  messageId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

export const POST = authed<{ id: string }>({ feature: "campaigns", rateLimit: { limit: 60, windowSec: 60 } }, async ({ req, user, params }) => {
  const { action, messageId } = await parseBody(req, body);
  const c = await Campaign.findById(params.id).select("createdBy").lean();
  if (!c || !canSee(user, c.createdBy)) throw notFound("Campaign not found");
  let result: unknown = { ok: true };
  switch (action) {
    case "start":
      await startCampaign(params.id);
      break;
    case "pause":
      await pauseCampaign(params.id);
      break;
    case "resume":
      await resumeCampaign(params.id);
      break;
    case "stop":
      await stopCampaign(params.id);
      break;
    case "retry":
      result = await retryFailed(params.id, messageId);
      break;
  }
  await audit(req, user.id, `campaign.${action}`, "campaign", params.id, messageId ? { messageId } : undefined);
  return result;
});
