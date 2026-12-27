import { Types } from "mongoose";
import { User, WaNumberAssignment, WhatsappAccount } from "../models";
import { isAdmin, isCompanyAdmin, isSuperAdmin, type SessionUser } from "./auth";
import { forbidden, notFound } from "./errors";
import { canManageMember } from "./scope";

/**
 * Sending accounts (mailboxes and WhatsApp numbers) are personal: each belongs to one employee, and an employee
 * has at most one of each.
 * - Employees use only the mailbox / number assigned to them.
 * - A Company Admin sees every account of the company, switches between them, and may send as any of them.
 * - The Super Admin sees every account, one at a time, but never sends.
 */

const oid = (id: string) => new Types.ObjectId(id);

/** Mailboxes this user may open. */
export async function accountFilter(user: SessionUser): Promise<Record<string, unknown>> {
  if (isSuperAdmin(user)) return {};
  if (isCompanyAdmin(user)) return { createdBy: { $in: user.memberIds.map(oid) } };
  return { assignedUser: oid(user.id) };
}

/** Adds `mine` (you added it), `canManage` and the `company` it belongs to (the company of whoever added it). */
export async function annotateAccounts<T extends { createdBy?: unknown }>(items: T[], user: SessionUser) {
  const ownerIds = [...new Set(items.map((a) => (a.createdBy ? String(a.createdBy) : "")).filter(Boolean))];
  const owners = new Map((await User.find({ _id: { $in: ownerIds } }).select("company").lean()).map((u) => [String(u._id), u]));
  return items.map((a) => {
    const owner = a.createdBy ? String(a.createdBy) : "";
    const company = (a as { company?: unknown }).company ?? owners.get(owner)?.company ?? null;
    return {
      ...a,
      mine: owner === user.id,
      canManage: owner === user.id || isSuperAdmin(user) || (owner !== "" && canManageMember(user, owner)),
      company: company ? String(company) : null,
    };
  });
}

/** WhatsApp numbers this user may open: all (Super Admin), the company's (Company Admin), or their own one (employee). */
export async function whatsappAccountFilter(user: SessionUser): Promise<Record<string, unknown>> {
  if (isSuperAdmin(user)) return {};
  if (isCompanyAdmin(user)) {
    const or: Record<string, unknown>[] = [{ createdBy: { $in: user.memberIds.map(oid) } }];
    if (user.company) or.push({ company: oid(user.company) });
    return { $or: or };
  }
  const a = user.company ? await WaNumberAssignment.findOne({ user: oid(user.id), company: oid(user.company), active: true }).select("whatsappAccount").lean() : null;
  return { _id: a ? a.whatsappAccount : null };
}

const READ_ONLY = "The Super Admin can read messages but not send them.";

/** Throws unless the user may send from this WhatsApp number (their own, for employees; any company number, for Company Admins). */
export async function assertCanUseWhatsappNumber(user: SessionUser, id: string) {
  if (isSuperAdmin(user)) throw forbidden(READ_ONLY);
  if (!Types.ObjectId.isValid(id)) throw notFound("WhatsApp number not found");
  const filter = await whatsappAccountFilter(user);
  // $and, not a spread: the employee filter is itself an `_id` match and must not replace this one.
  if (await WhatsappAccount.exists({ $and: [{ _id: oid(id) }, filter] })) return;
  if (!isAdmin(user)) {
    throw forbidden(
      filter._id ? "You can only send from the WhatsApp number assigned to you." : "No WhatsApp number is assigned to you yet. Ask your Company Admin to assign one.",
    );
  }
  throw notFound("WhatsApp number not found");
}

/** Throws unless the user may send from this mailbox (their own, for employees; any company mailbox, for Company Admins). */
export async function assertCanUseAccount(user: SessionUser, model: { exists: (f: Record<string, unknown>) => unknown }, id: string) {
  if (isSuperAdmin(user)) throw forbidden(READ_ONLY);
  if (!Types.ObjectId.isValid(id)) throw notFound("Account not found");
  if (await model.exists({ $and: [{ _id: oid(id) }, await accountFilter(user)] })) return;
  if (!isAdmin(user)) throw forbidden("You can only send from the mailbox assigned to you. Ask your Company Admin if you need one.");
  throw notFound("Account not found");
}

/** Throws unless the user may edit/remove this account (their own; a member's for their Company Admin; any for the Super Admin). */
export function assertCanManageAccount(user: SessionUser, account: { createdBy?: unknown } | null) {
  if (!account) throw notFound("Account not found");
  const owner = String(account.createdBy ?? "");
  if (owner !== user.id && !(owner && canManageMember(user, owner))) throw forbidden("You can only change accounts you added");
}
