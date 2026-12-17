import { bulkLeadSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { ownerFilter } from "@/server/lib/scope";
import { Activity, CampaignMessage, Contact, FollowUp, Lead } from "@/server/models";
import { changeLeadStatus } from "@/server/services/lead.service";

export const POST = authed({ feature: "leads", rateLimit: { limit: 30, windowSec: 60 } }, async ({ req, user }) => {
  const body = await parseBody(req, bulkLeadSchema);
  const { action, status } = body;
  // Silently drop ids that aren't this user's.
  const ids = (await Lead.find({ _id: { $in: body.ids }, ...ownerFilter(user) }).select("_id").lean()).map((l) => String(l._id));
  if (action === "status") {
    if (!status) throw badRequest("Pick a status");
    let changed = 0;
    for (const id of ids) if (await changeLeadStatus(id, status, user.id, "Bulk update")) changed++;
    await audit(req, user.id, "leads.bulk_status", "lead", undefined, { count: ids.length, status });
    return { changed };
  }
  if (action === "tag") {
    const tags = [...new Set(body.tags ?? [])];
    if (!tags.length) throw badRequest("Enter at least one tag");
    const { modifiedCount } = await Lead.updateMany({ _id: { $in: ids } }, { $addToSet: { tags: { $each: tags } } });
    await audit(req, user.id, "leads.bulk_tag", "lead", undefined, { count: ids.length, tags });
    return { changed: modifiedCount };
  }
  // Businesses are kept: they're the de-duplication memory, so a deleted lead isn't re-created by accident as "new".
  const { deletedCount } = await Lead.deleteMany({ _id: { $in: ids } });
  await Promise.all([
    Contact.deleteMany({ lead: { $in: ids } }),
    FollowUp.deleteMany({ lead: { $in: ids } }),
    Activity.deleteMany({ lead: { $in: ids } }),
    CampaignMessage.deleteMany({ lead: { $in: ids }, sentAt: null }),
  ]);
  await audit(req, user.id, "leads.bulk_delete", "lead", undefined, { count: deletedCount });
  return { deleted: deletedCount };
});
