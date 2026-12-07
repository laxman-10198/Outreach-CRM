import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { userCreateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { isSuperAdmin, normalizeRole } from "@/server/lib/auth";
import { badRequest, conflict, forbidden } from "@/server/lib/errors";
import { Company, User } from "@/server/models";
import { isDuplicateKey, statsByUser } from "@/server/services/user.service";

const FIELDS = "name email role company features credentialMode active blockedAt lastLoginAt createdAt";

/**
 * Users with their lead/campaign/message totals.
 * Super Admin: everyone (or one company with ?company=<id>). Company Admin: their company's members.
 */
export const GET = authed({ role: "COMPANY_ADMIN" }, async ({ req, user }) => {
  const companyParam = new URL(req.url).searchParams.get("company");
  const filter: Record<string, unknown> = isSuperAdmin(user)
    ? companyParam && Types.ObjectId.isValid(companyParam)
      ? { company: new Types.ObjectId(companyParam) }
      : {}
    : { company: new Types.ObjectId(user.company!) };
  const users = await User.find(filter).sort({ createdAt: 1 }).select(FIELDS).populate("company", "name active").lean();
  const stats = await statsByUser(users.map((u) => u._id));
  return {
    items: users.map((u) => ({ ...u, role: normalizeRole(u.role), stats: stats.get(String(u._id)) })),
  };
});

/**
 * Add a user. A Company Admin adds Users to their own company. The Super Admin can add a User or the
 * Company Admin to any company (one Company Admin per company). No one can add another Super Admin.
 */
export const POST = authed({ role: "COMPANY_ADMIN", rateLimit: { limit: 20, windowSec: 300 } }, async ({ req, user }) => {
  const b = await parseBody(req, userCreateSchema);
  let companyId: string;
  if (isSuperAdmin(user)) {
    if (!b.company) throw badRequest("Pick the company this user belongs to");
    companyId = b.company;
  } else {
    if (b.role !== "USER") throw forbidden("Only the Super Admin can add a Company Admin");
    companyId = user.company!;
  }
  const company = await Company.findById(companyId).select("name").lean();
  if (!company) throw badRequest("Company not found");
  if (await User.exists({ email: b.email.toLowerCase() })) throw conflict("A user with this email already exists");
  if (b.role === "COMPANY_ADMIN" && (await User.exists({ company: company._id, role: "COMPANY_ADMIN" }))) {
    throw conflict(`${company.name} already has a Company Admin`);
  }

  try {
    const u = await User.create({
      name: b.name,
      email: b.email.toLowerCase(),
      role: b.role,
      company: company._id,
      features: b.role === "USER" ? [...new Set(b.features)] : [],
      credentialMode: b.role === "USER" ? b.credentialMode : "SHARED",
      passwordHash: await bcrypt.hash(b.password, 12),
      createdBy: user.id,
    });
    await audit(req, user.id, "user.create", "user", u.id, { email: u.email, role: u.role, company: company.name, features: u.features });
    return { id: u.id };
  } catch (e) {
    if (isDuplicateKey(e)) throw conflict(b.role === "COMPANY_ADMIN" ? `${company.name} already has a Company Admin` : "A user with this email already exists");
    throw e;
  }
});
