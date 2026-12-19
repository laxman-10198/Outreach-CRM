import type { NextRequest } from "next/server";
import { Types } from "mongoose";
import { EmailAccount } from "../models";
import { accountFilter } from "./accounts";
import type { SessionUser } from "./auth";
import { canSee, ownerFilter, requestOwnerFilter } from "./scope";

/**
 * Which received emails a user sees in the Inbox:
 * - replies from leads: the lead's owner (and their Company Admin), as everywhere else in the CRM;
 * - any other mail (no lead): everyone who can use the mailbox it arrived in.
 */
export async function inboxScope(user: SessionUser, req?: NextRequest): Promise<Record<string, unknown>> {
  const leads = req ? await requestOwnerFilter(user, req) : ownerFilter(user);
  const accounts = await mailboxIds(user);
  return { $or: [leads, { owner: null, emailAccount: { $in: accounts } }] };
}

/** Mailboxes this user can use (send from, read). */
export async function mailboxIds(user: SessionUser): Promise<Types.ObjectId[]> {
  return EmailAccount.find(await accountFilter(user)).distinct("_id");
}

/** Whether this user may open one received email. */
export async function canSeeInbox(user: SessionUser, msg: { owner?: unknown; emailAccount?: unknown }) {
  if (msg.owner != null) return canSee(user, msg.owner);
  if (!msg.emailAccount) return false;
  return Boolean(await EmailAccount.exists({ _id: msg.emailAccount, ...(await accountFilter(user)) }));
}
