import bcrypt from "bcryptjs";
import { userUpdateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { normalizeRole } from "@/server/lib/auth";
import { badRequest, notFound } from "@/server/lib/errors";
import { Campaign, User } from "@/server/models";
import { pauseCampaign } from "@/server/services/campaign.service";
import { statsByUser } from "@/server/services/user.service";

/** One user's profile and totals (their leads etc. come from the normal list APIs with ?user=<id>). */
export const GET = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ params }) => {
  const u = await User.findById(params.id).select("name email role features credentialMode active blockedAt lastLoginAt createdAt").populate("createdBy", "name").lean();
  if (!u) throw notFound("User not found");
  const stats = (await statsByUser([u._id])).get(String(u._id));
  return { user: { ...u, role: normalizeRole(u.role), stats } };
});

/** Block / unblock, change features, rename, change role, or reset password. */
export const PATCH = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ req, user, params }) => {
  const b = await parseBody(req, userUpdateSchema);
  const target = await User.findById(params.id).select("+passwordHash");
  if (!target) throw notFound("User not found");
  if (target.id === user.id && (b.role || b.active === false)) throw badRequest("You can't change your own role or block yourself");

  let signOut = false;
  if (b.name !== undefined) target.name = b.name;
  if (b.features !== undefined) target.features = [...new Set(b.features)]; // applies on the user's next request — no re-login needed
  if (b.credentialMode !== undefined) target.credentialMode = b.credentialMode; // likewise immediate
  if (b.role !== undefined && b.role !== normalizeRole(target.role)) {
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
  await target.save();

  // A blocked user's outreach shouldn't keep going out. Paused (not stopped), so it can be resumed after unblocking.
  let pausedCampaigns = 0;
  if (b.active === false) {
    const running = await Campaign.find({ createdBy: target._id, status: { $in: ["RUNNING", "SCHEDULED"] } }).select("_id").lean();
    for (const c of running) {
      await pauseCampaign(String(c._id)).then(() => pausedCampaigns++).catch(() => undefined); // may have finished meanwhile
    }
  }

  const action = b.active === false ? "user.block" : b.active === true ? "user.unblock" : "user.update";
  await audit(req, user.id, action, "user", target.id, { ...b, password: b.password ? "(reset)" : undefined, pausedCampaigns: pausedCampaigns || undefined });
  return { ok: true, pausedCampaigns };
});
