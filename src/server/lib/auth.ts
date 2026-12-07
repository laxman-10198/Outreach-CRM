import type { NextRequest } from "next/server";
import { FEATURES, ROLE_RANK, ROLES, SUPER_ADMIN_HIDDEN_FEATURES, type CredentialMode, type Feature, type Role } from "@/lib/constants";
import { Company, User } from "../models";
import { forbidden, unauthorized } from "./errors";
import { SESSION_COOKIE, verifySession } from "./jwt";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  features: Feature[];
  credentialMode: CredentialMode;
  /** null only for the Super Admin. */
  company: string | null;
  companyName: string | null;
  /** The company's admin, whose senders SHARED users may use. */
  companyAdminId: string | null;
  /** Everyone in the user's company (including the user). Used to scope a Company Admin's queries. */
  memberIds: string[];
};

/** Roles from before the hierarchy (ADMIN, MANAGER, …) are treated as plain users until `npm run seed` migrates them. */
export const normalizeRole = (r: string | null | undefined): Role => ((ROLES as readonly string[]).includes(r ?? "") ? (r as Role) : "USER");

/**
 * Verifies the JWT *and* re-checks the user (and their company) in the DB so blocked users or companies,
 * revoked sessions and feature changes apply immediately.
 */
export async function getSessionUser(req: NextRequest): Promise<SessionUser | null> {
  const claims = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const user = await User.findById(claims.sub).select("name email role company features credentialMode active tokenVersion").lean();
  if (!user || !user.active || user.tokenVersion !== claims.tv) return null;
  const role = normalizeRole(user.role);
  const base = { id: String(user._id), name: user.name, email: user.email, role };

  if (role === "SUPER_ADMIN") {
    return { ...base, features: FEATURES.filter((f) => !SUPER_ADMIN_HIDDEN_FEATURES.includes(f)), credentialMode: "SHARED", company: null, companyName: null, companyAdminId: null, memberIds: [base.id] };
  }

  const company = user.company ? await Company.findById(user.company).select("name active").lean() : null;
  if (user.company && (!company || !company.active)) return null; // blocked (or deleted) company
  const members = company ? await User.find({ company: company._id }).select("_id role").lean() : [];
  return {
    ...base,
    features: role === "COMPANY_ADMIN" ? [...FEATURES] : ((user.features ?? []) as Feature[]),
    credentialMode: role === "COMPANY_ADMIN" ? "SHARED" : ((user.credentialMode ?? "SHARED") as CredentialMode),
    company: company ? String(company._id) : null,
    companyName: company?.name ?? null,
    companyAdminId: members.find((m) => m.role === "COMPANY_ADMIN")?._id.toString() ?? null,
    memberIds: members.length ? members.map((m) => String(m._id)) : [base.id],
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
export const isCompanyAdmin = (user: SessionUser) => user.role === "COMPANY_ADMIN";
/** Super Admin or Company Admin. */
export const isAdmin = (user: SessionUser) => user.role === "SUPER_ADMIN" || user.role === "COMPANY_ADMIN";
/** Company Admins have every feature; the Super Admin has all but SUPER_ADMIN_HIDDEN_FEATURES (already left out of their list). */
export const hasFeature = (user: SessionUser, feature: Feature) => isCompanyAdmin(user) || user.features.includes(feature);

/** Passes if the user has *any* of the given features. */
export function requireFeature(user: SessionUser, feature: Feature | Feature[]) {
  const list = Array.isArray(feature) ? feature : [feature];
  if (!list.some((f) => hasFeature(user, f))) throw forbidden("This feature isn't enabled for your account. Ask your Company Admin for access.");
}
