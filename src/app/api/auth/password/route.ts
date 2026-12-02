import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { changePasswordSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { sessionCookie, signSession } from "@/server/lib/jwt";
import { User } from "@/server/models";

export const POST = authed({ rateLimit: { limit: 5, windowSec: 900 } }, async ({ req, user }) => {
  const body = await parseBody(req, changePasswordSchema);
  const u = await User.findById(user.id).select("+passwordHash tokenVersion name role");
  if (!u || !(await bcrypt.compare(body.currentPassword, u.passwordHash))) throw badRequest("Current password is incorrect");
  u.passwordHash = await bcrypt.hash(body.newPassword, 12);
  u.tokenVersion += 1; // signs out every other session
  await u.save();
  (await cookies()).set(sessionCookie(await signSession({ sub: u.id, role: user.role, tv: u.tokenVersion, name: u.name })));
  await audit(req, user.id, "auth.password_changed", "user", user.id);
  return { ok: true };
});
