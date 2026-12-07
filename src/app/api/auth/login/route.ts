import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { loginSchema } from "@/lib/schemas";
import { open, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { normalizeRole } from "@/server/lib/auth";
import { forbidden, unauthorized } from "@/server/lib/errors";
import { sessionCookie, signSession } from "@/server/lib/jwt";
import { clientIp, rateLimit } from "@/server/lib/rate-limit";
import { Company, User } from "@/server/models";

// Constant-time-ish path for unknown emails so response timing doesn't reveal which accounts exist.
const DUMMY_HASH = "$2b$12$jONuShxjPvnvz1tDwYNJ1eRXIi4hmu/2UCn/5zlnNT4BvA4VpwAbG";

export const POST = open(async ({ req }) => {
  const ip = clientIp(req.headers);
  await rateLimit(`login-ip:${ip}`, 20, 15 * 60);
  const { email, password } = await parseBody(req, loginSchema);
  await rateLimit(`login-email:${email.toLowerCase()}`, 8, 15 * 60);

  const user = await User.findOne({ email: email.toLowerCase() }).select("+passwordHash name email role company active tokenVersion");
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    await audit(req, user?.id, "auth.login_failed", "user", undefined, { email });
    throw unauthorized("Invalid email or password");
  }
  // Only said after a correct password, so it doesn't reveal which emails have accounts.
  if (!user.active) {
    await audit(req, user.id, "auth.login_blocked", "user", user.id);
    throw forbidden(`Your account has been blocked. Please contact your ${normalizeRole(user.role) === "COMPANY_ADMIN" ? "Super Admin" : "Company Admin"}.`);
  }
  if (user.company) {
    const company = await Company.findById(user.company).select("active").lean();
    if (!company?.active) {
      await audit(req, user.id, "auth.login_blocked", "user", user.id, { reason: "company_blocked" });
      throw forbidden("Your company's access has been suspended. Please contact the Super Admin.");
    }
  }
  user.lastLoginAt = new Date();
  await user.save();

  const role = normalizeRole(user.role);
  const token = await signSession({ sub: user.id, role, tv: user.tokenVersion, name: user.name });
  (await cookies()).set(sessionCookie(token));
  await audit(req, user.id, "auth.login", "user", user.id);
  return { user: { id: user.id, name: user.name, email: user.email, role } };
});
