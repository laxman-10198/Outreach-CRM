import { Types } from "mongoose";
import { User, WaNumberAssignment, WhatsappAccount } from "../models";
import { isAdmin, isCompanyAdmin, isSuperAdmin, type SessionUser } from "./auth";
import { badRequest, forbidden, notFound } from "./errors";
import { canManageMember } from "./scope";

/**
 * Sending accounts (email senders, WhatsApp numbers):
 * - accounts a Company Admin adds are company senders. Each one is open to all the company's users on
 *   "Company's keys" (access "ALL", the default) or only to the employees the Company Admin picked (access "SELECTED").
 *   A picked employee can use it even when set to "their own keys";
 * - accounts a user adds are theirs alone (their Company Admin can see and manage them);
 * - each company runs on its own senders: the Super Admin doesn't add any, but sees and manages all of them.
 */

const oid = (id: string) => new Types.ObjectId(id);

export async function accountFilter(user: SessionUser): Promise<Record<string, unknown>> {
  if (isSuperAdmin(user)) return {};
  if (isCompanyAdmin(user)) return { createdBy: { $in: user.memberIds.map(oid) } };

  const me = oid(user.id);
  const admin = user.companyAdminId ? oid(user.companyAdminId) : null;
  const or: Record<string, unknown>[] = [{ createdBy: me }];
  // Picked by name for a company sender: always allowed.
  if (admin) or.push({ createdBy: admin, access: "SELECTED", allowedUsers: me });
  // Users on "their own keys" otherwise only send from accounts they added themselves.
  if (user.credentialMode !== "OWN" && admin) or.push({ createdBy: admin, access: { $ne: "SELECTED" } });
  return { $or: or };
}

/**
 * Adds `shared` (from the Company Admin), `mine`, `canManage` and, for company senders,
 * `shareable` + `company`. Who-has-access (`access`, `allowedUsers`) is only returned to those who manage it.
 */
export async function annotateAccounts<T extends { createdBy?: unknown; access?: unknown; allowedUsers?: unknown }>(items: T[], user: SessionUser) {
  const ownerIds = [...new Set(items.map((a) => (a.createdBy ? String(a.createdBy) : "")).filter(Boolean))];
  const owners = new Map(
    (await User.find({ _id: { $in: ownerIds } }).select("role company").lean()).map((u) => [String(u._id), u]),
  );
  return items.map(({ access, allowedUsers, ...a }) => {
    const owner = a.createdBy ? String(a.createdBy) : "";
    const mine = owner === user.id;
    const shared = !mine && owner !== "" && owner === user.companyAdminId;
    const canManage = mine || isSuperAdmin(user) || (owner !== "" && canManageMember(user, owner));
    const ownerDoc = owners.get(owner);
    const shareable = ownerDoc?.role === "COMPANY_ADMIN";
    return {
      ...a,
      shared,
      mine,
      canManage,
      shareable,
      company: shareable && ownerDoc?.company ? String(ownerDoc.company) : null,
      ...(canManage && shareable
        ? { access: access === "SELECTED" ? "SELECTED" : "ALL", allowedUsers: ((allowedUsers as unknown[]) ?? []).map(String) }
        : {}),
    };
  });
}

/**
 * WhatsApp numbers are company numbers that the Company Admin connects and assigns:
 * - the Super Admin sees all; a Company Admin sees and may send from every number in their company;
 * - an employee may send only from the one number assigned to them (see WaNumberAssignment). No assignment, no number.
 */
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

/** Throws unless the user may start a WhatsApp send from this number (their assigned one, for employees). */
export async function assertCanUseWhatsappNumber(user: SessionUser, id: string) {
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

/** Throws unless the user may send from this account. */
export async function assertCanUseAccount(user: SessionUser, model: { exists: (f: Record<string, unknown>) => unknown }, id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Account not found");
  const ok = await model.exists({ _id: id, ...(await accountFilter(user)) });
  if (!ok) throw notFound("Account not found");
}

/** Throws unless the user may edit/remove this account (their own; a member's for their Company Admin; any for the Super Admin). */
export function assertCanManageAccount(user: SessionUser, account: { createdBy?: unknown } | null) {
  if (!account) throw notFound("Account not found");
  const owner = String(account.createdBy ?? "");
  if (owner !== user.id && !(owner && canManageMember(user, owner))) throw forbidden("You can only change accounts you added");
}

/**
 * Validates a change to who may use a company sender: only senders the Company Admin added can be shared,
 * only by that Company Admin (or the Super Admin), and only with that company's users.
 * Returns the `$set` to apply.
 */
export async function accountAccessUpdate(user: SessionUser, account: { createdBy?: unknown } | null, input: { access: "ALL" | "SELECTED"; allowedUsers: string[] }) {
  if (!account) throw notFound("Account not found");
  const ownerId = String(account.createdBy ?? "");
  const owner = ownerId ? await User.findById(ownerId).select("role company").lean() : null;
  if (!owner || owner.role !== "COMPANY_ADMIN" || !owner.company) {
    throw badRequest("Only senders the Company Admin added can be shared with employees");
  }
  if (!isSuperAdmin(user) && ownerId !== user.id) throw forbidden("Only your Company Admin can change who uses this sender");

  const ids = [...new Set(input.allowedUsers)];
  if (input.access === "SELECTED" && ids.length) {
    const members = await User.countDocuments({ _id: { $in: ids.map(oid) }, company: owner.company, role: "USER" });
    if (members !== ids.length) throw badRequest("Pick employees from this company only");
  }
  return { access: input.access, allowedUsers: input.access === "SELECTED" ? ids.map(oid) : [] };
}
