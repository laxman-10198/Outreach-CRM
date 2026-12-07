import bcrypt from "bcryptjs";
import { companyCreateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { conflict } from "@/server/lib/errors";
import { Company, User } from "@/server/models";
import { isDuplicateKey, statsByUser } from "@/server/services/user.service";

/** Every company with its admin, member counts and totals. Super Admin only. */
export const GET = authed({ role: "SUPER_ADMIN" }, async () => {
  const [companies, members] = await Promise.all([
    Company.find().sort({ createdAt: 1 }).lean(),
    User.find({ company: { $ne: null } }).select("name email role company active").lean(),
  ]);
  const stats = await statsByUser(members.map((m) => m._id));
  return {
    items: companies.map((c) => {
      const mine = members.filter((m) => String(m.company) === String(c._id));
      const admin = mine.find((m) => m.role === "COMPANY_ADMIN");
      const totals = mine.reduce(
        (t, m) => {
          const s = stats.get(String(m._id));
          return s ? { leads: t.leads + s.leads, campaigns: t.campaigns + s.campaigns, messagesSent: t.messagesSent + s.messagesSent } : t;
        },
        { leads: 0, campaigns: 0, messagesSent: 0 },
      );
      return {
        _id: String(c._id),
        name: c.name,
        active: c.active,
        blockedAt: c.blockedAt,
        createdAt: c.createdAt,
        admin: admin ? { _id: String(admin._id), name: admin.name, email: admin.email, active: admin.active } : null,
        users: mine.length,
        activeUsers: mine.filter((m) => m.active).length,
        stats: totals,
      };
    }),
  };
});

/** Creates a company together with its Company Admin. */
export const POST = authed({ role: "SUPER_ADMIN", rateLimit: { limit: 20, windowSec: 300 } }, async ({ req, user }) => {
  const b = await parseBody(req, companyCreateSchema);
  const email = b.admin.email.toLowerCase();
  if (await User.exists({ email })) throw conflict("A user with this email already exists");

  let company;
  try {
    company = await Company.create({ name: b.name, createdBy: user.id });
  } catch (e) {
    if (isDuplicateKey(e)) throw conflict("A company with this name already exists");
    throw e;
  }
  try {
    const admin = await User.create({
      name: b.admin.name,
      email,
      role: "COMPANY_ADMIN",
      company: company._id,
      passwordHash: await bcrypt.hash(b.admin.password, 12),
      createdBy: user.id,
    });
    await audit(req, user.id, "company.create", "company", company.id, { name: company.name, admin: email });
    return { id: company.id, adminId: admin.id };
  } catch (e) {
    await Company.deleteOne({ _id: company._id }); // don't leave a company without the admin it was created for
    if (isDuplicateKey(e)) throw conflict("A user with this email already exists");
    throw e;
  }
});
