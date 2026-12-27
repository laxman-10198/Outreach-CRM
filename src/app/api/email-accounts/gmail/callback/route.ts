import { cookies } from "next/headers";
import { authed } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { assertCanManageAccount } from "@/server/lib/accounts";
import { encryptJSON, safeEqual, verifyToken } from "@/server/lib/crypto";
import { env } from "@/server/lib/env";
import { EmailAccount } from "@/server/models";
import { resolveCredential } from "@/server/services/credential.service";
import { exchangeGmailCode } from "@/server/services/email.service";
import { ownMailboxSet } from "@/server/services/mailbox-assignment.service";

const back = (q: string) => Response.redirect(`${env().APP_URL}/email?${q}`, 302);

export const GET = authed({ feature: "email", notForSuperAdmin: "Each company connects its own senders. The Super Admin doesn't add any." }, async ({ req, user }) => {
  const url = new URL(req.url);
  const jar = await cookies();
  const nonce = jar.get("lx_oauth")?.value;
  jar.delete({ name: "lx_oauth", path: "/api/email-accounts/gmail" });

  if (url.searchParams.get("error")) return back(`gmail=denied`);
  const raw = verifyToken(url.searchParams.get("state") ?? "", "gmail-oauth");
  const state = raw ? (JSON.parse(raw) as { u: string; n: string; exp: number }) : null;
  if (!state || !nonce || !safeEqual(state.n, nonce) || state.u !== user.id || state.exp < Date.now()) {
    return back("gmail=invalid_state");
  }
  const code = url.searchParams.get("code");
  if (!code) return back("gmail=missing_code");

  try {
    const client = await resolveCredential("google_oauth", user);
    if (!client) return back("gmail=no_client");
    const { email, name, creds } = await exchangeGmailCode(code, { clientId: client.values.clientId, clientSecret: client.values.clientSecret });
    const existing = await EmailAccount.findOne({ email }).select("createdBy").lean();
    if (existing) assertCanManageAccount(user, existing); // already connected by another user
    const own = await ownMailboxSet(user, email);
    const account = await EmailAccount.findOneAndUpdate(
      { email },
      {
        $set: { type: "GMAIL", email, displayName: name, credentials: encryptJSON(creds), status: "CONNECTED", active: true, ...own },
        $setOnInsert: { dailyLimit: 400, createdBy: user.id },
        $unset: { lastError: 1 },
      },
      { upsert: true, new: true },
    ).lean();
    await audit(req, user.id, "email_account.gmail_connected", "emailAccount", String(account._id), { email });
    return back(`gmail=connected&email=${encodeURIComponent(email)}`);
  } catch (e) {
    console.error("[gmail-oauth]", e);
    return back(`gmail=error&message=${encodeURIComponent((e as Error).message.slice(0, 200))}`);
  }
});
