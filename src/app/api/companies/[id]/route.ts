import { Types } from "mongoose";
import { companyUpdateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest, conflict, notFound } from "@/server/lib/errors";
import { Company, User } from "@/server/models";
import { isDuplicateKey, pauseCampaignsOf } from "@/server/services/user.service";

const find = async (id: string) => (Types.ObjectId.isValid(id) ? Company.findById(id) : null);

export const GET = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ params }) => {
  const c = await Company.findById(Types.ObjectId.isValid(params.id) ? params.id : null).populate("createdBy", "name").lean();
  if (!c) throw notFound("Company not found");
  const admin = await User.findOne({ company: c._id, role: "COMPANY_ADMIN" }).select("name email active").lean();
  return { company: { ...c, admin } };
});

/** Rename, block / unblock, allow platform keys, or hand the Company Admin role to another member. Super Admin only. */
export const PATCH = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ req, user, params }) => {
  const b = await parseBody(req, companyUpdateSchema);
  const company = await find(params.id);
  if (!company) throw notFound("Company not found");

  if (b.name !== undefined) company.name = b.name;
  const blocking = b.active === false && company.active;
  if (b.active !== undefined) {
    company.active = b.active;
    company.blockedAt = b.active ? undefined : new Date();
  }
  try {
    await company.save();
  } catch (e) {
    if (isDuplicateKey(e)) throw conflict("A company with this name already exists");
    throw e;
  }

  if (b.adminUserId) {
    const next = await User.findOne({ _id: b.adminUserId, company: company._id });
    if (!next) throw badRequest("That user isn't in this company");
    if (next.role !== "COMPANY_ADMIN") {
      // Demote the current admin first: the database allows one Company Admin per company.
      await User.updateMany({ company: company._id, role: "COMPANY_ADMIN" }, { $set: { role: "USER" }, $inc: { tokenVersion: 1 } });
      next.role = "COMPANY_ADMIN";
      next.tokenVersion += 1;
      await next.save();
    }
  }

  // Members of a blocked company are signed out on their next request (the session check looks at the company).
  // Their outreach is paused, so it can be resumed after unblocking.
  let pausedCampaigns = 0;
  if (blocking) {
    const members = await User.find({ company: company._id }).select("_id").lean();
    pausedCampaigns = await pauseCampaignsOf(members.map((m) => m._id));
  }

  const action = b.active === false ? "company.block" : b.active === true ? "company.unblock" : "company.update";
  await audit(req, user.id, action, "company", company.id, { ...b, pausedCampaigns: pausedCampaigns || undefined });
  return { ok: true, pausedCampaigns };
});
