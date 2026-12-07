import { z } from "zod";
import { CREDENTIAL_PROVIDERS, CREDENTIAL_SCOPES, type CredentialProvider } from "@/lib/constants";
import { authed, parseBody, parseQuery } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { forbidden, notFound } from "@/server/lib/errors";
import { deleteCredential, saveCredential, visibleProviders } from "@/server/services/credential.service";

const scopeQ = z.object({ scope: z.enum(CREDENTIAL_SCOPES).default("USER") });
const body = z.object({ scope: z.enum(CREDENTIAL_SCOPES).default("USER"), values: z.record(z.string(), z.string().max(2000)) });

/** Who may save which scope is checked in saveCredential / deleteCredential. */
function check(user: Parameters<typeof visibleProviders>[0], provider: string) {
  if (!(CREDENTIAL_PROVIDERS as readonly string[]).includes(provider)) throw notFound("Unknown provider");
  if (!visibleProviders(user).includes(provider as CredentialProvider)) throw forbidden();
  return provider as CredentialProvider;
}

/** Save or replace a key. Super Admin: PLATFORM. Company Admin: COMPANY (used by their users). Anyone: their own (USER). */
export const PUT = authed<{ provider: string }>({ rateLimit: { limit: 20, windowSec: 300 } }, async ({ req, user, params }) => {
  const b = await parseBody(req, body);
  const provider = check(user, params.provider);
  await saveCredential(provider, b.scope, user, b.values);
  await audit(req, user.id, "credential.save", "credential", provider, { scope: b.scope });
  return { ok: true };
});

export const DELETE = authed<{ provider: string }>({}, async ({ req, user, params }) => {
  const { scope } = parseQuery(req, scopeQ);
  const provider = check(user, params.provider);
  if (!(await deleteCredential(provider, scope, user))) throw notFound("No key saved");
  await audit(req, user.id, "credential.delete", "credential", provider, { scope });
  return { ok: true };
});
