import { CREDENTIAL_META, CREDENTIAL_PROVIDERS, type CredentialMode, type CredentialProvider } from "@/lib/constants";
import { hasFeature, isSuperAdmin, normalizeRole, type SessionUser } from "../lib/auth";
import { decryptJSON, encryptJSON } from "../lib/crypto";
import { HttpError } from "../lib/errors";
import { Credential, User } from "../models";

export type CredentialValues = Record<string, string>;
export type CredentialSource = "platform" | "env" | "user";

/** Legacy .env values — still honoured, ranked just below a platform key saved in the app. */
function envValues(provider: CredentialProvider): CredentialValues | null {
  const e = process.env;
  const pick = (v: Record<string, string | undefined>) => (Object.values(v).every(Boolean) ? (v as CredentialValues) : null);
  switch (provider) {
    case "google_places":
      return pick({ apiKey: e.GOOGLE_PLACES_API_KEY });
    case "google_oauth":
      return pick({ clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET });
    case "whatsapp_webhook":
      return pick({ appSecret: e.WHATSAPP_APP_SECRET, verifyToken: e.WHATSAPP_VERIFY_TOKEN });
    case "email_webhook":
      return pick({ secret: e.EMAIL_WEBHOOK_SECRET });
  }
}

async function load(provider: CredentialProvider, scope: "PLATFORM" | "USER", owner: string | null) {
  const doc = await Credential.findOne({ provider, scope, owner }).select("+values").lean();
  return doc ? decryptJSON<CredentialValues>(doc.values) : null;
}

export type KeyUser = { id: string; credentialMode?: CredentialMode | null };

/** Looks up a user's key mode by id (e.g. the owner of a Gmail account, from the worker). */
export async function keyUserById(id: string | null | undefined): Promise<KeyUser | null> {
  if (!id) return null;
  const u = await User.findById(id).select("role credentialMode").lean();
  if (!u) return null;
  return { id, credentialMode: normalizeRole(u.role) === "SUPER_ADMIN" ? "SHARED" : ((u.credentialMode ?? "SHARED") as CredentialMode) };
}

/**
 * The key a request should use.
 * - User on "Super Admin's keys" (SHARED, the default): Super Admin's key → .env → the user's own key.
 *   So when both have pasted a key, the Super Admin's wins.
 * - User on "Their own keys" (OWN): only the user's own key.
 * - No user (webhooks): the platform key.
 */
export async function resolveCredential(provider: CredentialProvider, user?: KeyUser | null) {
  const own = user?.credentialMode === "OWN" && !CREDENTIAL_META[provider].platformOnly;
  if (!own) {
    const platform = await load(provider, "PLATFORM", null);
    if (platform) return { values: platform, source: "platform" as CredentialSource };
    const fromEnv = envValues(provider);
    if (fromEnv) return { values: fromEnv, source: "env" as CredentialSource };
  }
  if (user && !CREDENTIAL_META[provider].platformOnly) {
    const mine = await load(provider, "USER", user.id);
    if (mine) return { values: mine, source: "user" as CredentialSource };
  }
  return null;
}

/** Like resolveCredential, but throws a friendly error pointing at the Keys & Credentials page. */
export async function requireCredential(provider: CredentialProvider, user?: KeyUser | null) {
  const c = await resolveCredential(provider, user);
  if (!c) {
    const who = user?.credentialMode === "OWN" ? "Add your own key" : "Ask your Super Admin to add one, or add your own key";
    throw new HttpError(412, `${CREDENTIAL_META[provider].label} isn't set up yet. ${who} under Keys & Credentials to use this service.`, {
      code: "credential_missing",
      provider,
    });
  }
  return c.values;
}

function mask(v: string) {
  if (v.length <= 8) return "••••••";
  return `${v.slice(0, 4)}••••${v.slice(-4)}`;
}

/** Providers this user may see on the Keys & Credentials page. */
export function visibleProviders(user: SessionUser) {
  if (isSuperAdmin(user)) return [...CREDENTIAL_PROVIDERS];
  return CREDENTIAL_PROVIDERS.filter((p) => {
    const m = CREDENTIAL_META[p];
    return !m.platformOnly && (!m.feature || hasFeature(user, m.feature));
  });
}

/** Status only — masked hints, never values. */
export async function credentialStatus(user: SessionUser) {
  const providers = visibleProviders(user);
  const docs = await Credential.find({
    provider: { $in: providers },
    $or: [{ scope: "PLATFORM" }, { scope: "USER", owner: user.id }],
  }).lean();
  return providers.map((provider) => {
    const platform = docs.find((d) => d.provider === provider && d.scope === "PLATFORM");
    const mine = docs.find((d) => d.provider === provider && d.scope === "USER");
    const env = Boolean(envValues(provider));
    const own = user.credentialMode === "OWN" && !CREDENTIAL_META[provider].platformOnly;
    const active: CredentialSource | null =
      !own && platform ? "platform" : !own && env ? "env" : mine && !CREDENTIAL_META[provider].platformOnly ? "user" : null;
    const summary = (d?: typeof platform) =>
      d ? { set: true, hints: Object.fromEntries(d.hints ? Object.entries(d.hints) : []), updatedAt: d.updatedAt } : { set: false };
    // Users on their own keys don't see the Super Admin's key details at all.
    return { provider, platform: own ? { set: false } : summary(platform), mine: summary(mine), env: own ? false : env, active };
  });
}

export async function saveCredential(provider: CredentialProvider, scope: "PLATFORM" | "USER", user: SessionUser, input: CredentialValues) {
  const meta = CREDENTIAL_META[provider];
  if (scope === "USER" && meta.platformOnly) throw new HttpError(403, "Only the Super Admin can set this key");
  const owner = scope === "USER" ? user.id : null;

  // Blank secret fields keep their saved value, so a key can be partly updated without re-pasting the secret.
  const existing = await load(provider, scope, owner);
  const values: CredentialValues = {};
  for (const f of meta.fields) {
    const v = (input[f.key] ?? "").trim() || existing?.[f.key] || "";
    if (!v) throw new HttpError(400, `${f.label} is required`);
    if (v.length > 2000) throw new HttpError(400, `${f.label} is too long`);
    values[f.key] = v;
  }
  const hints = Object.fromEntries(meta.fields.map((f) => [f.key, f.secret ? mask(values[f.key]) : values[f.key]]));
  await Credential.findOneAndUpdate(
    { provider, scope, owner },
    { $set: { values: encryptJSON(values), hints, updatedBy: user.id } },
    { upsert: true },
  );
}

export async function deleteCredential(provider: CredentialProvider, scope: "PLATFORM" | "USER", user: SessionUser) {
  const res = await Credential.deleteOne({ provider, scope, owner: scope === "USER" ? user.id : null });
  return res.deletedCount > 0;
}
