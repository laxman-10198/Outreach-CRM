import { Types } from "mongoose";
import { inboxBulkSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { assertCanChangeMail, inboxScope } from "@/server/lib/inbox-scope";
import { CampaignMessage, InboxMessage, MailDraft } from "@/server/models";
import { trashInMailbox } from "@/server/services/inbox.service";
import { restoreInMailbox } from "@/server/services/mailbox.service";

/** Several messages at once: read / unread, star / unstar, delete, restore, delete forever. */
export const POST = authed({ feature: "email", rateLimit: { limit: 60, windowSec: 60 } }, async ({ req, user }) => {
  assertCanChangeMail(user);
  const { kind, ids, action } = await parseBody(req, inboxBulkSchema);
  const _id = { $in: ids.map((id) => new Types.ObjectId(id)) };

  if (kind === "draft") {
    if (action !== "trash" && action !== "delete_forever") throw badRequest("Drafts can only be discarded");
    const r = await MailDraft.deleteMany({ _id, owner: user.id });
    return { ok: true, count: r.deletedCount };
  }

  if (kind === "out") {
    if (action !== "trash") throw badRequest("Sent mail can only be removed from the Sent folder");
    const r = await CampaignMessage.updateMany({ _id, ...(await inboxScope(user)), channel: "EMAIL" }, { $set: { hiddenAt: new Date() } });
    await audit(req, user.id, "inbox.sent.hide", "campaignMessage", undefined, { count: r.modifiedCount });
    return { ok: true, count: r.modifiedCount };
  }

  const scope = { _id, ...(await inboxScope(user)), purgedAt: null };
  const now = new Date();
  let count = 0;
  switch (action) {
    case "read":
      count = (await InboxMessage.updateMany({ ...scope, readAt: null }, { $set: { readAt: now, readBy: user.id } })).modifiedCount;
      break;
    case "unread":
      count = (await InboxMessage.updateMany(scope, { $unset: { readAt: 1, readBy: 1 } })).modifiedCount;
      break;
    case "star":
      count = (await InboxMessage.updateMany({ ...scope, starredAt: null }, { $set: { starredAt: now } })).modifiedCount;
      break;
    case "unstar":
      count = (await InboxMessage.updateMany(scope, { $unset: { starredAt: 1 } })).modifiedCount;
      break;
    case "trash": {
      const rows = await InboxMessage.find({ ...scope, deletedAt: null }).select("emailAccount imapUid imapFolder gmailId").lean();
      count = (await InboxMessage.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $set: { deletedAt: now, deletedBy: user.id } })).modifiedCount;
      for (const r of rows) await trashInMailbox(r);
      break;
    }
    case "restore": {
      const rows = await InboxMessage.find({ ...scope, deletedAt: { $ne: null } }).select("emailAccount gmailId").lean();
      count = (await InboxMessage.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $unset: { deletedAt: 1, deletedBy: 1 } })).modifiedCount;
      for (const r of rows) await restoreInMailbox(r);
      break;
    }
    case "delete_forever":
      count = (
        await InboxMessage.updateMany(
          { ...scope, deletedAt: { $ne: null } },
          { $set: { purgedAt: now, deletedBy: user.id }, $unset: { html: 1, text: 1, snippet: 1, attachments: 1 } },
        )
      ).modifiedCount;
      break;
  }
  if (["trash", "restore", "delete_forever"].includes(action)) await audit(req, user.id, `inbox.bulk.${action}`, "inboxMessage", undefined, { count });
  return { ok: true, count };
});
