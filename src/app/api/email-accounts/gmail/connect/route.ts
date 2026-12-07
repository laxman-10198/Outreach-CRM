import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authed } from "@/server/lib/api";
import { signToken } from "@/server/lib/crypto";
import { env } from "@/server/lib/env";
import { resolveCredential } from "@/server/services/credential.service";
import { gmailAuthUrl } from "@/server/services/email.service";

/** Starts Google OAuth. State is signed and bound to a short-lived httpOnly cookie (CSRF protection). */
export const GET = authed({ feature: "email", notForSuperAdmin: "Each company connects its own senders. The Super Admin doesn't add any." }, async ({ user }) => {
  // The OAuth client comes from Keys & Credentials: the company's, else the user's own (see resolveCredential).
  const client = await resolveCredential("google_oauth", user);
  if (!client) return Response.redirect(`${env().APP_URL}/email?gmail=no_client`, 302);
  const nonce = randomBytes(16).toString("base64url");
  const state = signToken(JSON.stringify({ u: user.id, n: nonce, exp: Date.now() + 10 * 60_000 }), "gmail-oauth");
  (await cookies()).set({ name: "lx_oauth", value: nonce, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/email-accounts/gmail", maxAge: 600 });
  return Response.redirect(gmailAuthUrl(state, client.values.clientId), 302);
});
