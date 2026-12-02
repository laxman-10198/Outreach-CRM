import type { NextRequest } from "next/server";
import { FEATURES, ROLE_RANK, ROLES, type CredentialMode, type Feature, type Role } from "@/lib/constants";
import { User } from "../models";
import { forbidden, unauthorized } from "./errors";
import { SESSION_COOKIE, verifySession } from "./jwt";

export type SessionUser = { id: string; name: string; email: string; role: Role; features: Feature[]; credentialMode: CredentialMode };

/** Roles from before the two-tier model (ADMIN, MANAGER, …) are treated as plain users until `npm run seed` migrates them. */
export const normalizeRole = (r: string | null | undefined): Role => ((ROLES as readonly string[]).includes(r ?? "") ? (r as Role) : "USER");

/** Verifies the JWT *and* re-checks the user in the DB so blocked users, revoked sessions and feature changes apply immediately. */
export async function getSessionUser(req: NextRequest): Promise<SessionUser | null> {
  const claims = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const user = await User.findById(claims.sub).select("name email role features credentialMode active tokenVersion").lean();
  if (!user || !user.active || user.tokenVersion !== claims.tv) return null;
  const role = normalizeRole(user.role);
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role,
    features: role === "SUPER_ADMIN" ? [...FEATURES] : ((user.features ?? []) as Feature[]),
    credentialMode: role === "SUPER_ADMIN" ? "SHARED" : ((user.credentialMode ?? "SHARED") as CredentialMode),
  };
}

export async function requireUser(req: NextRequest, minRole: Role = "USER"): Promise<SessionUser> {
  const user = await getSessionUser(req);
  if (!user) throw unauthorized();
  if (ROLE_RANK[user.role] < ROLE_RANK[minRole]) throw forbidden();
  return user;
}

export const hasRole = (user: SessionUser, minRole: Role) => ROLE_RANK[user.role] >= ROLE_RANK[minRole];
export const isSuperAdmin = (user: SessionUser) => user.role === "SUPER_ADMIN";
export const hasFeature = (user: SessionUser, feature: Feature) => isSuperAdmin(user) || user.features.includes(feature);

/** Passes if the user has *any* of the given features. */
export function requireFeature(user: SessionUser, feature: Feature | Feature[]) {
  const list = Array.isArray(feature) ? feature : [feature];
  if (!list.some((f) => hasFeature(user, f))) throw forbidden("This feature isn't enabled for your account. Ask your Super Admin for access.");
}
