import { mailDraftSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { notFound } from "@/server/lib/errors";
import { EmailAccount, MailDraft } from "@/server/models";
import { draftFields } from "../shared";

const own = (id: string, owner: string) => {
  if (!/^[a-f\d]{24}$/i.test(id)) throw notFound("Draft not found");
  return { _id: id, owner };
};

/** A draft, to open it again in the compose window. Drafts are personal: only their writer sees them. */
export const GET = authed<{ id: string }>({ feature: "email" }, async ({ user, params }) => {
  const d = await MailDraft.findOne(own(params.id, user.id)).lean();
  if (!d) throw notFound("Draft not found");
  const account = d.emailAccount ? await EmailAccount.findById(d.emailAccount).select("email").lean() : null;
  return {
    id: String(d._id),
    mode: d.mode,
    sourceKind: d.sourceKind ?? null,
    sourceId: d.sourceId ? String(d.sourceId) : null,
    accountId: d.emailAccount ? String(d.emailAccount) : null,
    account: account?.email ?? null,
    to: d.to ?? [],
    cc: d.cc ?? [],
    bcc: d.bcc ?? [],
    subject: d.subject ?? "",
    html: d.html ?? "",
    savedAt: d.updatedAt,
  };
});

/** Saves the latest text of a draft (the compose window saves as you write). */
export const PUT = authed<{ id: string }>({ feature: "email", rateLimit: { limit: 120, windowSec: 60 } }, async ({ req, user, params }) => {
  const b = await parseBody(req, mailDraftSchema);
  const d = await MailDraft.findOneAndUpdate(own(params.id, user.id), { $set: draftFields(b) }, { returnDocument: "after" }).lean();
  if (!d) throw notFound("Draft not found");
  return { id: String(d._id), savedAt: d.updatedAt };
});

/** Discards a draft. */
export const DELETE = authed<{ id: string }>({ feature: "email" }, async ({ user, params }) => {
  await MailDraft.deleteOne(own(params.id, user.id));
  return { ok: true };
});
