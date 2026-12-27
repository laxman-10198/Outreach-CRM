import { Types } from "mongoose";
import { EmailAccount } from "../models";
import { accountFilter } from "./accounts";
import { forbidden } from "./errors";
import { isSuperAdmin, type SessionUser } from "./auth";

/**
 * Email belongs to the mailbox it arrived in (or was sent from), and each mailbox belongs to one employee:
 * - an employee sees their own mailbox's mail;
 * - a Company Admin switches between the company's mailboxes and may act on them;
 * - the Super Admin switches between all mailboxes and only reads.
 */
export async function inboxScope(user: SessionUser): Promise<Record<string, unknown>> {
  return { emailAccount: { $in: await mailboxIds(user) } };
}

/** Mailboxes this user can open. */
export async function mailboxIds(user: SessionUser): Promise<Types.ObjectId[]> {
  return EmailAccount.find(await accountFilter(user)).distinct("_id");
}

/** The one mailbox being looked at: the one asked for if allowed, else the first. Null when the user has none. */
export async function currentMailbox(user: SessionUser, wanted?: string | null): Promise<Types.ObjectId | null> {
  const filter = await accountFilter(user);
  if (wanted && Types.ObjectId.isValid(wanted) && (await EmailAccount.exists({ $and: [{ _id: new Types.ObjectId(wanted) }, filter] }))) {
    return new Types.ObjectId(wanted);
  }
  return ((await EmailAccount.findOne(filter).sort({ active: -1, createdAt: 1, _id: 1 }).select("_id").lean())?._id as Types.ObjectId) ?? null;
}

/** Whether this user may open one received email. */
export async function canSeeInbox(user: SessionUser, msg: { emailAccount?: unknown }) {
  if (!msg.emailAccount) return false;
  return Boolean(await EmailAccount.exists({ $and: [{ _id: msg.emailAccount }, await accountFilter(user)] }));
}

/** The Super Admin reads mail but never changes or sends it. */
export function assertCanChangeMail(user: SessionUser) {
  if (isSuperAdmin(user)) throw forbidden("The Super Admin can read email but not change or send it.");
}
