import { Types } from "mongoose";
import type { NextRequest } from "next/server";
import { isSuperAdmin, type SessionUser } from "./auth";

const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * Mongo filter limiting a query to the data this user may see.
 * - Users only ever see their own records.
 * - Super Admins see everything, or one user's data when `forUser` is given.
 */
export function ownerFilter(user: SessionUser, field = "owner", forUser?: string | null): Record<string, Types.ObjectId> {
  if (isSuperAdmin(user)) return forUser && OBJECT_ID.test(forUser) ? { [field]: new Types.ObjectId(forUser) } : {};
  return { [field]: new Types.ObjectId(user.id) };
}

/** `?user=<id>` lets a Super Admin narrow any list to one user. Ignored for normal users. */
export function userParam(req: NextRequest) {
  return new URL(req.url).searchParams.get("user");
}

/** Whether this user may see a record owned by `ownerId`. Callers answer 404 (not 403) so other users' ids aren't confirmed. */
export function canSee(user: SessionUser, ownerId: unknown) {
  return isSuperAdmin(user) || (ownerId != null && String(ownerId) === user.id);
}
