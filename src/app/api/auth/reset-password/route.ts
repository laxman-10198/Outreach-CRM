import bcrypt from "bcryptjs";
import { timingSafeEqual } from "node:crypto";
import { resetPasswordSchema } from "@/lib/schemas";
import { open, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { clientIp, rateLimit } from "@/server/lib/rate-limit";
import { PasswordReset, User } from "@/server/models";
import { resetCodeHash } from "@/server/lib/password-reset";

const MAX_ATTEMPTS = 5;
const wrongCode = () => badRequest("That code is wrong or has expired. Ask for a new one.");

/** Sets a new password with the emailed code, then signs the account out on every device. */
export const POST = open(async ({ req }) => {
  await rateLimit(`reset-ip:${clientIp(req.headers)}`, 20, 15 * 60);
  const b = await parseBody(req, resetPasswordSchema);
  const email = b.email.toLowerCase();

  const reset = await PasswordReset.findOne({ email, usedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  if (!reset || reset.attempts >= MAX_ATTEMPTS) throw wrongCode();
  const given = Buffer.from(resetCodeHash(email, b.code));
  if (!timingSafeEqual(given, Buffer.from(reset.codeHash))) {
    await PasswordReset.updateOne({ _id: reset._id }, { $inc: { attempts: 1 } });
    throw wrongCode();
  }
  // Use the code exactly once, even if two requests race.
  const claimed = await PasswordReset.findOneAndUpdate({ _id: reset._id, usedAt: null }, { $set: { usedAt: new Date() } });
  if (!claimed) throw wrongCode();

  const user = await User.findById(reset.user).select("_id active");
  if (!user || !user.active) throw wrongCode();
  await User.updateOne({ _id: user._id }, { $set: { passwordHash: await bcrypt.hash(b.password, 12) }, $inc: { tokenVersion: 1 } });
  await PasswordReset.deleteMany({ user: user._id, usedAt: null });
  await audit(req, String(user._id), "auth.password_reset", "user", String(user._id));
  return { ok: true };
});
