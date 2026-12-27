import { Types } from "mongoose";
import { isSuperAdmin, type SessionUser } from "../lib/auth";
import { badRequest, conflict, notFound } from "../lib/errors";
import { EmailAccount, User } from "../models";
import { notify } from "./notification.service";

/**
 * Mailbox ↔ employee, one to one: a mailbox has at most one employee (`assignedUser`) and an employee at most one
 * mailbox (unique index `one_mailbox_per_employee`). Only that employee sends and reads through it; their Company
 * Admin can switch to it as well.
 */

const isDuplicate = (e: unknown) => (e as { code?: number }).code === 11000;

/** The company a mailbox belongs to: the company of whoever connected it. */
export async function companyOfMailbox(m: { createdBy?: unknown }) {
  if (!m.createdBy) return null;
  return ((await User.findById(m.createdBy).select("company").lean())?.company as Types.ObjectId | null) ?? null;
}

export type MailboxChange = { previous: string | null; userId: string | null };

export async function assignMailbox(admin: SessionUser, mailboxId: string, userId: string | null, opts: { move?: boolean; replace?: boolean } = {}): Promise<MailboxChange> {
  if (!Types.ObjectId.isValid(mailboxId)) throw notFound("Mailbox not found");
  const mailbox = await EmailAccount.findById(mailboxId).select("_id email createdBy assignedUser").lean();
  if (!mailbox) throw notFound("Mailbox not found");
  const company = await companyOfMailbox(mailbox);
  if (!company || (!isSuperAdmin(admin) && String(company) !== admin.company)) throw notFound("Mailbox not found");
  const previous = mailbox.assignedUser ? String(mailbox.assignedUser) : null;

  if (!userId) {
    await EmailAccount.updateOne({ _id: mailbox._id }, { $set: { assignedUser: null } });
    return { previous, userId: null };
  }

  if (!Types.ObjectId.isValid(userId)) throw badRequest("Pick an employee");
  const target = await User.findOne({ _id: userId, company, role: "USER", active: true }).select("_id name").lean();
  if (!target) throw badRequest("Pick an active employee from this mailbox's company");
  if (previous === String(target._id)) throw conflict(`${mailbox.email} is already ${target.name}'s mailbox`);

  if (previous && !opts.replace) {
    const holder = await User.findById(previous).select("name").lean();
    throw conflict(`${mailbox.email} belongs to ${holder?.name ?? "another employee"}. A mailbox can have only one employee: take it from them first.`);
  }
  const other = await EmailAccount.findOne({ assignedUser: target._id, _id: { $ne: mailbox._id } }).select("_id email").lean();
  if (other) {
    if (!opts.move) throw conflict(`${target.name} already has ${other.email}. An employee can have only one mailbox: remove it first, or move them.`);
    await EmailAccount.updateOne({ _id: other._id, assignedUser: target._id }, { $set: { assignedUser: null } });
  }

  try {
    // Only if nobody changed it meanwhile.
    const r = await EmailAccount.updateOne({ _id: mailbox._id, assignedUser: mailbox.assignedUser ?? null }, { $set: { assignedUser: target._id } });
    if (!r.modifiedCount) throw conflict("This mailbox was just changed by someone else. Refresh and try again.");
  } catch (e) {
    if (isDuplicate(e)) throw conflict(`${target.name} was just given another mailbox. Refresh and try again.`);
    throw e;
  }

  if (String(target._id) !== admin.id) {
    await notify([String(target._id)], { type: "NUMBER_ASSIGNED", title: "A mailbox was assigned to you", body: `${mailbox.email}: you now send and receive email through it.`, link: "/inbox" });
  }
  return { previous, userId: String(target._id) };
}

/**
 * When an employee connects a mailbox themselves, it becomes theirs: returns the `$set` for it.
 * Refused if they already have a different one (one mailbox per employee). Admin-connected mailboxes start unassigned.
 */
export async function ownMailboxSet(user: SessionUser, email: string): Promise<{ assignedUser?: Types.ObjectId }> {
  if (user.role !== "USER") return {};
  const other = await EmailAccount.findOne({ assignedUser: new Types.ObjectId(user.id), email: { $ne: email } }).select("email").lean();
  if (other) throw conflict(`You already have a mailbox (${other.email}). Each employee can have one: ask your Company Admin to remove it first.`);
  return { assignedUser: new Types.ObjectId(user.id) };
}
