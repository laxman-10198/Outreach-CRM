import bcrypt from "bcryptjs";
import { userUpdateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { isSuperAdmin, normalizeRole } from "@/server/lib/auth";
import { badRequest, conflict, forbidden, notFound } from "@/server/lib/errors";
import { canManageMember } from "@/server/lib/scope";
import { User } from "@/server/models";
import { isDuplicateKey, pauseCampaignsOf, statsByUser } from "@/server/services/user.service";

/** One user's profile and totals (their leads etc. come from the normal list APIs with ?user=<id>). */
export const GET = authed<{ id: string }>({ role: "COMPANY_ADMIN" }, async ({ user, params }) => {
  if (!canManageMember(user, params.id)) throw notFound("User not found");
  const u = await User.findById(params.id)
    .select("name email role company features credentialMode active blockedAt lastLoginAt createdAt")
    .populate("createdBy", "name")
    .populate("company", "name active")
    .lean();
  if (!u) throw notFound("User not found");
  const stats = (await statsByUser([u._id])).get(String(u._id));
  return { user: { ...u, role: normalizeRole(u.role), stats } };
});

/**
 * Block / unblock, change features or key mode, rename, or reset password.
 * Company Admins manage their own company's users; the Super Admin manages everyone and can also
 * make a user their company's admin (or demote one).
 */
export const PATCH = authed<{ id: string }>({ role: "COMPANY_ADMIN" }, async ({ req, user, params }) => {
  const b = await parseBody(req, userUpdateSchema);
  if (!canManageMember(user, params.id)) throw notFound("User not found");
  const target = await User.findById(params.id).select("+passwordHash");
  if (!target) throw notFound("User not found");
  const targetRole = normalizeRole(target.role);
  const self = target.id === user.id;

  if (self && (b.role || b.active === false)) throw badRequest("You can't change your own role or block yourself");
  if (targetRole === "SUPER_ADMIN" && !self) throw forbidden();
  if (b.role !== undefined && b.role !== targetRole) {
    if (!isSuperAdmin(user)) throw forbidden("Only the Super Admin can change who the Company Admin is");
    if (!target.company) throw badRequest("This user isn't in a company");
  }
  if (!isSuperAdmin(user) && targetRole === "COMPANY_ADMIN" && !self) throw forbidden();

  let signOut = false;
  if (b.name !== undefined) target.name = b.name;
  // Features and key mode only mean something for Users; they apply on the user's next request — no re-login needed.
  if (b.features !== undefined) target.features = [...new Set(b.features)];
  if (b.credentialMode !== undefined) target.credentialMode = b.credentialMode;
  if (b.role !== undefined && b.role !== targetRole) {
    target.role = b.role;
    signOut = true;
  }
  if (b.active !== undefined && b.active !== target.active) {
    target.active = b.active;
    target.blockedAt = b.active ? undefined : new Date();
    signOut = true;
  }
  if (b.password) {
    target.passwordHash = await bcrypt.hash(b.password, 12);
    signOut = true;
  }
  if (signOut) target.tokenVersion += 1; // ends every existing session for this user
  try {
    await target.save();
  } catch (e) {
    if (isDuplicateKey(e)) throw conflict("This company already has a Company Admin. Change that user to a User first.");
    throw e;
  }

  // A blocked user's outreach shouldn't keep going out. Paused (not stopped), so it can be resumed after unblocking.
  const pausedCampaigns = b.active === false ? await pauseCampaignsOf([target._id]) : 0;

  const action = b.active === false ? "user.block" : b.active === true ? "user.unblock" : "user.update";
  await audit(req, user.id, action, "user", target.id, { ...b, password: b.password ? "(reset)" : undefined, pausedCampaigns: pausedCampaigns || undefined });
  return { ok: true, pausedCampaigns };
});
