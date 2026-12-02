import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authed } from "@/server/lib/api";
import { signToken } from "@/server/lib/crypto";
import { gmailAuthUrl } from "@/server/services/email.service";

/** Starts Google OAuth. State is signed and bound to a short-lived httpOnly cookie (CSRF protection). */
export const GET = authed({ role: "SUPER_ADMIN" }, async ({ user }) => {
  const nonce = randomBytes(16).toString("base64url");
  const state = signToken(JSON.stringify({ u: user.id, n: nonce, exp: Date.now() + 10 * 60_000 }), "gmail-oauth");
  (await cookies()).set({ name: "lx_oauth", value: nonce, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/email-accounts/gmail", maxAge: 600 });
  return Response.redirect(gmailAuthUrl(state), 302);
});
