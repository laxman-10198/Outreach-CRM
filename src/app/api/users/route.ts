import bcrypt from "bcryptjs";
import { userCreateSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { normalizeRole } from "@/server/lib/auth";
import { conflict } from "@/server/lib/errors";
import { User } from "@/server/models";
import { statsByUser } from "@/server/services/user.service";

/** All users with their lead/campaign/message totals. Super Admin only. */
export const GET = authed({ role: "SUPER_ADMIN" }, async () => {
  const users = await User.find().sort({ createdAt: 1 }).select("name email role features credentialMode active blockedAt lastLoginAt createdAt").lean();
  const stats = await statsByUser(users.map((u) => u._id));
  return {
    items: users.map((u) => ({ ...u, role: normalizeRole(u.role), stats: stats.get(String(u._id)) })),
  };
});

export const POST = authed({ role: "SUPER_ADMIN", rateLimit: { limit: 20, windowSec: 300 } }, async ({ req, user }) => {
  const b = await parseBody(req, userCreateSchema);
  if (await User.exists({ email: b.email.toLowerCase() })) throw conflict("A user with this email already exists");
  const u = await User.create({
    name: b.name,
    email: b.email.toLowerCase(),
    role: b.role,
    features: b.role === "SUPER_ADMIN" ? [] : [...new Set(b.features)],
    credentialMode: b.credentialMode,
    passwordHash: await bcrypt.hash(b.password, 12),
    createdBy: user.id,
  });
  await audit(req, user.id, "user.create", "user", u.id, { email: u.email, role: u.role, features: u.features });
  return { id: u.id };
});
