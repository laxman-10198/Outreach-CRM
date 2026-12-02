import { z } from "zod";
import { CREDENTIAL_PROVIDERS, type CredentialProvider } from "@/lib/constants";
import { authed, parseBody, parseQuery } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { isSuperAdmin } from "@/server/lib/auth";
import { forbidden, notFound } from "@/server/lib/errors";
import { deleteCredential, saveCredential, visibleProviders } from "@/server/services/credential.service";

const scopeQ = z.object({ scope: z.enum(["PLATFORM", "USER"]).default("USER") });
const body = z.object({ scope: z.enum(["PLATFORM", "USER"]).default("USER"), values: z.record(z.string(), z.string().max(2000)) });

function check(user: Parameters<typeof visibleProviders>[0], provider: string, scope: "PLATFORM" | "USER") {
  if (!(CREDENTIAL_PROVIDERS as readonly string[]).includes(provider)) throw notFound("Unknown provider");
  if (!visibleProviders(user).includes(provider as CredentialProvider)) throw forbidden();
  if (scope === "PLATFORM" && !isSuperAdmin(user)) throw forbidden("Only the Super Admin can set platform keys");
  return provider as CredentialProvider;
}

/** Save or replace a key. Super Admin: scope PLATFORM (shared with all users). Users: their own key. */
export const PUT = authed<{ provider: string }>({ rateLimit: { limit: 20, windowSec: 300 } }, async ({ req, user, params }) => {
  const b = await parseBody(req, body);
  const provider = check(user, params.provider, b.scope);
  await saveCredential(provider, b.scope, user, b.values);
  await audit(req, user.id, "credential.save", "credential", provider, { scope: b.scope });
  return { ok: true };
});

export const DELETE = authed<{ provider: string }>({}, async ({ req, user, params }) => {
  const { scope } = parseQuery(req, scopeQ);
  const provider = check(user, params.provider, scope);
  if (!(await deleteCredential(provider, scope, user))) throw notFound("No key saved");
  await audit(req, user.id, "credential.delete", "credential", provider, { scope });
  return { ok: true };
});
