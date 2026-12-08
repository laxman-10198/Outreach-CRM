import { randomInt } from "node:crypto";
import { forgotPasswordSchema } from "@/lib/schemas";
import { open, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { HttpError } from "@/server/lib/errors";
import { RESET_CODE_MINUTES, RESET_RESEND_SECONDS as RESEND_SECONDS, resetCodeHash } from "@/server/lib/password-reset";
import { clientIp, rateLimit } from "@/server/lib/rate-limit";
import { Company, PasswordReset, User } from "@/server/models";
import { chargeUsage } from "@/server/services/billing.service";
import { resetEmailReady, sendCodeEmail } from "@/server/services/mail.service";

/**
 * "Forgot password?": emails a 6-digit code. The answer is the same whether or not the email has an
 * account (or is blocked), so it can't be used to find out who is registered.
 */
export const POST = open(async ({ req }) => {
  const ip = clientIp(req.headers);
  await rateLimit(`forgot-ip:${ip}`, 10, 15 * 60);
  const email = (await parseBody(req, forgotPasswordSchema)).email.toLowerCase();
  await rateLimit(`forgot-email:${email}`, 5, 60 * 60);
  if (!(await resetEmailReady())) {
    throw new HttpError(503, "Password reset by email isn't set up yet. Ask your Company Admin (or the Super Admin) to reset your password.");
  }

  const reply = { sent: true, expiresInMinutes: RESET_CODE_MINUTES, resendInSeconds: RESEND_SECONDS };
  const latest = await PasswordReset.findOne({ email, usedAt: null }).sort({ createdAt: -1 }).lean();
  if (latest && Date.now() - latest.createdAt.getTime() < RESEND_SECONDS * 1000) {
    throw new HttpError(429, `Wait ${RESEND_SECONDS} seconds before asking for a new code`);
  }

  const user = await User.findOne({ email }).select("name email active company").lean();
  if (!user || !user.active) return reply;
  if (user.company && !(await Company.exists({ _id: user.company, active: true }))) return reply;

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await PasswordReset.deleteMany({ user: user._id, usedAt: null });
  const reset = await PasswordReset.create({
    user: user._id,
    email,
    codeHash: resetCodeHash(email, code),
    expiresAt: new Date(Date.now() + RESET_CODE_MINUTES * 60_000),
  });
  try {
    await sendCodeEmail({ email: user.email, name: user.name }, code, { minutes: RESET_CODE_MINUTES, purpose: "reset your password" });
  } catch (e) {
    await PasswordReset.deleteOne({ _id: reset._id }); // so they can ask again straight away
    throw e;
  }
  // Billed only when a real email went out (not the dev console fallback). Reset is never blocked by an unpaid bill.
  if (await resetEmailReady()) await chargeUsage({ company: user.company, user: user._id, kind: "password_reset" }).catch((e) => console.error("[billing] reset charge failed", e.message));
  await audit(req, String(user._id), "auth.password_forgot", "user", String(user._id));
  return reply;
});
