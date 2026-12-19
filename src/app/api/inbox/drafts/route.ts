import { mailDraftSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { badRequest } from "@/server/lib/errors";
import { MailDraft } from "@/server/models";
import { draftFields } from "./shared";

const MAX_DRAFTS = 200;

/** Saves a new draft from the compose window. */
export const POST = authed(
  { feature: "email", notForSuperAdmin: "Mail is written by each company from its own mailboxes.", rateLimit: { limit: 60, windowSec: 60 } },
  async ({ req, user }) => {
    const b = await parseBody(req, mailDraftSchema);
    if ((await MailDraft.countDocuments({ owner: user.id })) >= MAX_DRAFTS) throw badRequest(`You have ${MAX_DRAFTS} drafts. Delete some to save more.`);
    const d = await MailDraft.create({ owner: user.id, ...draftFields(b) });
    return { id: String(d._id), savedAt: d.updatedAt };
  },
);
