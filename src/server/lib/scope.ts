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
 * Templates are platform (`company: null`, from the Super Admin), team (`company` set, `owner: null`) or
 * personal (`owner` = the employee who made it).
 * - Employees use platform + team templates and their own personal ones.
 * - A Company Admin sees all of the company's templates, including employees' personal ones.
 * - The Super Admin sees all.
 */
export function templateFilter(user: SessionUser): Record<string, unknown> {
  if (isSuperAdmin(user)) return {};
  const company = user.company ? new Types.ObjectId(user.company) : null;
  if (isCompanyAdmin(user)) return { company: { $in: [company, null] } };
  return {
    $and: [{ company: { $in: [company, null] } }, { $or: [{ owner: null }, { owner: { $exists: false } }, { owner: new Types.ObjectId(user.id) }] }],
  };
}

/** The `company` a template this user creates belongs to (null = platform template). */
export const templateCompany = (user: SessionUser) => (isSuperAdmin(user) ? null : user.company);

/** Who owns a template this user creates: employees make personal templates; admins make team ones. */
export const templateOwner = (user: SessionUser) => (user.role === "USER" ? user.id : null);

/**
 * Editing: the Super Admin edits any template; a Company Admin their company's (team and personal);
 * an employee only their own personal templates.
 */
export function canEditTemplate(user: SessionUser, t: { company?: unknown; owner?: unknown }) {
  if (isSuperAdmin(user)) return true;
  if (t.company == null || String(t.company) !== user.company) return false;
  if (isCompanyAdmin(user)) return true;
  return t.owner != null && String(t.owner) === user.id;
}
