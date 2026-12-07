import { Types } from "mongoose";
import type { NextRequest } from "next/server";
import { User } from "../models";
import { isCompanyAdmin, isSuperAdmin, type SessionUser } from "./auth";

const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * Mongo filter limiting a query to the data this user may see.
 * - Users only ever see their own records.
 * - A Company Admin sees everyone's in their company, or one member's when `forUser` is given.
 * - The Super Admin sees everything, or one user's data when `forUser` is given.
 */
export function ownerFilter(user: SessionUser, field = "owner", forUser?: string | null): Record<string, unknown> {
  const one = forUser && OBJECT_ID.test(forUser) ? forUser : null;
  if (isSuperAdmin(user)) return one ? { [field]: new Types.ObjectId(one) } : {};
  if (isCompanyAdmin(user)) {
    if (one && user.memberIds.includes(one)) return { [field]: new Types.ObjectId(one) };
    return { [field]: { $in: user.memberIds.map((id) => new Types.ObjectId(id)) } };
  }
  return { [field]: new Types.ObjectId(user.id) };
}

/** `?user=<id>` lets an admin narrow any list to one user. Ignored for normal users. */
export function userParam(req: NextRequest) {
  return new URL(req.url).searchParams.get("user");
}

/**
 * `ownerFilter` driven by the request: `?user=<id>` narrows to one user (admins), and for the Super Admin
 * `?company=<id>` narrows to everyone in that company.
 */
export async function requestOwnerFilter(user: SessionUser, req: NextRequest, field = "owner"): Promise<Record<string, unknown>> {
  const sp = new URL(req.url).searchParams;
  const company = sp.get("company");
  if (isSuperAdmin(user) && !sp.get("user") && company && OBJECT_ID.test(company)) {
    const ids = await User.find({ company }).distinct("_id");
    return { [field]: { $in: ids } };
  }
  return ownerFilter(user, field, sp.get("user"));
}

/** Whether this user may see a record owned by `ownerId`. Callers answer 404 (not 403) so other users' ids aren't confirmed. */
export function canSee(user: SessionUser, ownerId: unknown) {
  if (isSuperAdmin(user)) return true;
  if (ownerId == null) return false;
  const owner = String(ownerId);
  return owner === user.id || (isCompanyAdmin(user) && user.memberIds.includes(owner));
}

/** Whether `user` may manage `targetId` as an admin (the Super Admin: anyone; a Company Admin: their company's members). */
export function canManageMember(user: SessionUser, targetId: string) {
  return isSuperAdmin(user) || (isCompanyAdmin(user) && user.memberIds.includes(targetId));
}

/**
 * Templates belong to a company (`company` set) or to the platform (`company: null`, made by the Super Admin).
 * Everyone can use their company's and the platform's templates; the Super Admin sees all.
 */
export function templateFilter(user: SessionUser): Record<string, unknown> {
  if (isSuperAdmin(user)) return {};
  return { company: { $in: [user.company ? new Types.ObjectId(user.company) : null, null] } };
}

/** The `company` a template this user creates belongs to (null = platform template). */
export const templateCompany = (user: SessionUser) => (isSuperAdmin(user) ? null : user.company);

/** Editing: the Super Admin edits any template; others only their own company's. */
export function canEditTemplate(user: SessionUser, t: { company?: unknown }) {
  return isSuperAdmin(user) || (t.company != null && String(t.company) === user.company);
}
