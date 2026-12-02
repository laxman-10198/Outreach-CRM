import { Types } from "mongoose";
import { User } from "../models";
import { isSuperAdmin, type SessionUser } from "./auth";
import { forbidden, notFound } from "./errors";

/**
 * Sending accounts (email senders, WhatsApp numbers):
 * - accounts added by a Super Admin are shared with users on "Super Admin's keys" (the default);
 * - accounts a user adds are theirs alone;
 * - the Super Admin sees and manages all of them.
 */
async function superAdminIds() {
  const rows = await User.find({ role: "SUPER_ADMIN" }).select("_id").lean();
  return rows.map((r) => r._id as Types.ObjectId);
}

export async function accountFilter(user: SessionUser): Promise<Record<string, unknown>> {
  if (isSuperAdmin(user)) return {};
  // Users the Super Admin set to "their own keys" only send from accounts they added themselves.
  if (user.credentialMode === "OWN") return { createdBy: new Types.ObjectId(user.id) };
  return { createdBy: { $in: [new Types.ObjectId(user.id), ...(await superAdminIds())] } };
}

/** Adds `shared` (from a Super Admin), `mine` and `canManage` to each account row. */
export async function annotateAccounts<T extends { createdBy?: unknown }>(items: T[], user: SessionUser) {
  const admins = new Set((await superAdminIds()).map(String));
  return items.map((a) => {
    const owner = a.createdBy ? String(a.createdBy) : "";
    const shared = !owner || admins.has(owner);
    const mine = owner === user.id;
    return { ...a, shared, mine, canManage: isSuperAdmin(user) || mine };
  });
}

/** Throws unless the user may send from this account. */
export async function assertCanUseAccount(user: SessionUser, model: { exists: (f: Record<string, unknown>) => unknown }, id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Account not found");
  const ok = await model.exists({ _id: id, ...(await accountFilter(user)) });
  if (!ok) throw notFound("Account not found");
}

/** Throws unless the user may edit/remove this account (their own, or any for the Super Admin). */
export function assertCanManageAccount(user: SessionUser, account: { createdBy?: unknown } | null) {
  if (!account) throw notFound("Account not found");
  if (!isSuperAdmin(user) && String(account.createdBy ?? "") !== user.id) throw forbidden("You can only change accounts you added");
}
