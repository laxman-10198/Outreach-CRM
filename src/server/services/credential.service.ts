import { randomInt } from "node:crypto";
import { CREDENTIAL_META, CREDENTIAL_PROVIDERS, type CredentialMode, type CredentialProvider, type CredentialScope, type Role } from "@/lib/constants";
import { hasFeature, isSuperAdmin, normalizeRole, type SessionUser } from "../lib/auth";
import { decryptJSON, encryptJSON } from "../lib/crypto";
import { HttpError } from "../lib/errors";
import { Credential, User } from "../models";

export type CredentialValues = Record<string, string>;
export type CredentialSource = "platform" | "env" | "company" | "user";

/** Legacy .env values for system (PLATFORM) keys — still honoured, ranked just below a key saved in the app. */
function envValues(provider: CredentialProvider): CredentialValues | null {
  const e = process.env;
  const pick = (v: Record<string, string | undefined>) => (Object.values(v).every(Boolean) ? (v as CredentialValues) : null);
  switch (provider) {
    case "google_places":
      return pick({ apiKey: e.GOOGLE_PLACES_API_KEY });
    default:
      return null; // company services have no server-wide fallback
  }
}

async function load(provider: CredentialProvider, scope: CredentialScope, owner: string | null) {
  const doc = await Credential.findOne({ provider, scope, owner }).select("+values").lean();
  return doc ? decryptJSON<CredentialValues>(doc.values) : null;
}

/** Who a key is being resolved for. A SessionUser fits; so does keyUserById's result (worker). */
export type KeyUser = {
  id: string;
  role?: Role;
  credentialMode?: CredentialMode | null;
  company?: string | null;
};

/** Looks up a user's key settings by id (e.g. the owner of a Gmail account, from the worker). */
export async function keyUserById(id: string | null | undefined): Promise<KeyUser | null> {
  if (!id) return null;
  const u = await User.findById(id).select("role credentialMode company").lean();
  if (!u) return null;
  const role = normalizeRole(u.role);
  return {
    id,
    role,
    credentialMode: role === "USER" ? ((u.credentialMode ?? "SHARED") as CredentialMode) : "SHARED",
    company: u.company ? String(u.company) : null,
  };
}

/**
 * The key a request should use.
 * - System services (PLATFORM, e.g. Google Places): the Super Admin's key → .env, for everyone.
 * - Company services (Gmail, WhatsApp, email): never the platform's.
 *   - Company-Admin-only settings (webhook secrets): the company's key.
 *   - User on "Their own keys" (OWN): only the user's own key.
 *   - Company Admin, or user on "Company's keys" (SHARED): company key → the user's own key.
 */
export async function resolveCredential(provider: CredentialProvider, user?: KeyUser | null) {
  const meta = CREDENTIAL_META[provider];
  if (meta.level === "PLATFORM") {
    const saved = await load(provider, "PLATFORM", null);
    if (saved) return { values: saved, source: "platform" as CredentialSource };
    const fromEnv = envValues(provider);
    return fromEnv ? { values: fromEnv, source: "env" as CredentialSource } : null;
  }
  if (!user || user.role === "SUPER_ADMIN") return null;

  const own = user.role === "USER" && user.credentialMode === "OWN";
  if ((!own || meta.companyAdminOnly) && user.company) {
    const company = await load(provider, "COMPANY", user.company);
    if (company) return { values: company, source: "company" as CredentialSource };
  }
  if (meta.companyAdminOnly) return null;
  const mine = await load(provider, "USER", user.id);
  return mine ? { values: mine, source: "user" as CredentialSource } : null;
}

/** Every company's saved values for a company service — for matching an incoming webhook to the company that signed it. */
export async function companyCredentials(provider: CredentialProvider) {
  const docs = await Credential.find({ provider, scope: "COMPANY" }).select("+values owner").lean();
  return docs.map((d) => ({ company: String(d.owner), values: decryptJSON<CredentialValues>(d.values) }));
}

/** Like resolveCredential, but throws a friendly error pointing at the Keys & Credentials page. */
export async function requireCredential(provider: CredentialProvider, user?: KeyUser | null) {
  const c = await resolveCredential(provider, user);
  if (!c) {
    const meta = CREDENTIAL_META[provider];
    if (meta.level === "PLATFORM") {
      const who = user?.role === "SUPER_ADMIN" ? "Add it" : "Ask the Super Admin to add it";
      throw new HttpError(412, `${meta.label} isn't set up on the platform yet. ${who} under Keys & Credentials.`, { code: "credential_missing", provider });
    }
    const who =
      user?.role === "COMPANY_ADMIN"
        ? "Add your company's key"
        : meta.companyAdminOnly
          ? "Ask your Company Admin to add it"
          : user?.credentialMode === "OWN"
            ? "Add your own key"
            : "Ask your Company Admin to add one, or add your own key";
    throw new HttpError(412, `${meta.label} isn't set up yet. ${who} under Keys & Credentials to use this service.`, {
      code: "credential_missing",
      provider,
    });
  }
  return c.values;
}

/** Every saved value is shown as its first 4 and last 4 characters: 2365XXXXXXXX3664. Short values show no characters. */
function mask(v: string) {
  if (v.length <= 8) return "XXXXXXXX";
  return `${v.slice(0, 4)}XXXXXXXX${v.slice(-4)}`;
}

/** Hints saved before this format (secrets as "GOCS••••cjdS", other fields in full) get the same mask when shown. */
function displayHint(h: unknown) {
  const v = String(h ?? "");
  if (/^X+$/.test(v) || /^.{4}X{8}.{4}$/.test(v)) return v;
  if (/^•+$/.test(v)) return "XXXXXXXX";
  if (v.includes("••••")) return v.replace(/•+/, "XXXXXXXX");
  return mask(v);
}

/** Providers this user may see on the Keys & Credentials page: system keys for the Super Admin, company services for companies. */
export function visibleProviders(user: SessionUser) {
  if (isSuperAdmin(user)) return CREDENTIAL_PROVIDERS.filter((p) => CREDENTIAL_META[p].level === "PLATFORM");
  return CREDENTIAL_PROVIDERS.filter((p) => {
    const m = CREDENTIAL_META[p];
    if (m.level !== "COMPANY") return false;
    if (m.companyAdminOnly && user.role !== "COMPANY_ADMIN") return false;
    return !m.feature || hasFeature(user, m.feature);
  });
}

/** Status only — masked hints, never values. */
export async function credentialStatus(user: SessionUser) {
  const providers = visibleProviders(user);
  const or: Record<string, unknown>[] = [{ scope: "PLATFORM" }, { scope: "USER", owner: user.id }];
  if (user.company) or.push({ scope: "COMPANY", owner: user.company });
  const docs = await Credential.find({ provider: { $in: providers }, $or: or }).lean();
  const sa = isSuperAdmin(user);
  const own = user.role === "USER" && user.credentialMode === "OWN";
  const summary = (d: (typeof docs)[number] | undefined, withHints: boolean) =>
    d ? { set: true, ...(withHints ? { hints: Object.fromEntries(d.hints ? Object.entries(d.hints).map(([k, h]) => [k, displayHint(h)]) : []), updatedAt: d.updatedAt } : {}) } : { set: false };

  return providers.map((provider) => {
    const find = (scope: CredentialScope) => docs.find((d) => d.provider === provider && d.scope === scope);
    if (CREDENTIAL_META[provider].level === "PLATFORM") {
      const platformDoc = find("PLATFORM");
      const env = Boolean(envValues(provider));
      return {
        provider,
        platform: summary(platformDoc, sa),
        company: { set: false },
        mine: { set: false },
        env,
        active: (platformDoc ? "platform" : env ? "env" : null) as CredentialSource | null,
      };
    }
    const companyDoc = own ? undefined : find("COMPANY");
    const mineDoc = find("USER");
    return {
      provider,
      platform: { set: false },
      company: summary(companyDoc, user.role === "COMPANY_ADMIN"),
      mine: summary(mineDoc, true),
      env: false,
      active: (companyDoc ? "company" : mineDoc ? "user" : null) as CredentialSource | null,
    };
  });
}

/** Where a key is saved: the platform (Super Admin), the user's company (Company Admin) or the user themselves. */
function ownerFor(scope: CredentialScope, user: SessionUser) {
  if (scope === "PLATFORM") {
    if (!isSuperAdmin(user)) throw new HttpError(403, "Only the Super Admin can set platform keys");
    return null;
  }
  if (scope === "COMPANY") {
    if (user.role !== "COMPANY_ADMIN" || !user.company) throw new HttpError(403, "Only your Company Admin can set company keys");
    return user.company;
  }
  return user.id;
}

export async function saveCredential(provider: CredentialProvider, scope: CredentialScope, user: SessionUser, input: CredentialValues) {
  const meta = CREDENTIAL_META[provider];
  if (meta.level === "PLATFORM" && scope !== "PLATFORM") throw new HttpError(403, "Only the Super Admin can set this key");
  if (meta.level === "COMPANY" && scope === "PLATFORM") throw new HttpError(400, "Each company sets this key itself");
  if (meta.companyAdminOnly && scope !== "COMPANY") throw new HttpError(403, "Only your Company Admin can set this key");
  const owner = ownerFor(scope, user);

  // Blank secret fields keep their saved value, so a key can be partly updated without re-pasting the secret.
  const existing = await load(provider, scope, owner);
  const values: CredentialValues = {};
  for (const f of meta.fields) {
    const v = (input[f.key] ?? "").trim() || existing?.[f.key] || "";
    if (!v && f.optional) continue;
    if (!v) throw new HttpError(400, `${f.label} is required`);
    if (v.length > 2000) throw new HttpError(400, `${f.label} is too long`);
    values[f.key] = v;
  }
  if (provider === "system_smtp") {
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new HttpError(400, "Port must be a number, e.g. 465");
    // Sign in to the mailbox before saving, so a wrong password shows up now rather than when someone needs a reset code.
    const { verifySmtp } = await import("./email.service");
    await verifySmtp({ host: values.host, port, secure: port === 465, username: values.username, password: values.password });
  }
  const hints = Object.fromEntries(meta.fields.filter((f) => values[f.key]).map((f) => [f.key, mask(values[f.key])]));
  await Credential.findOneAndUpdate(
    { provider, scope, owner },
    { $set: { values: encryptJSON(values), hints, updatedBy: user.id } },
    { upsert: true },
  );
}

export async function deleteCredential(provider: CredentialProvider, scope: CredentialScope, user: SessionUser) {
  const res = await Credential.deleteOne({ provider, scope, owner: ownerFor(scope, user) });
  return res.deletedCount > 0;
}

const TOKEN_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** 32 random letters and digits (crypto-random, no bias). */
export function randomToken(length = 32) {
  let t = "";
  for (let i = 0; i < length; i++) t += TOKEN_CHARS[randomInt(TOKEN_CHARS.length)];
  return t;
}

/**
 * Super Admin: replaces the platform WhatsApp webhook's verify token with a new 32-character one and saves it at once.
 * The app secret is kept. The old token stops working immediately. Returns the new token, shown in full only this once.
 */
export async function regenerateWhatsappVerifyToken(user: SessionUser) {
  if (!isSuperAdmin(user)) throw new HttpError(403, "Only the Super Admin can generate the webhook token");
  const verifyToken = randomToken(32);
  const existing = await load("whatsapp_webhook", "PLATFORM", null);
  await saveCredential("whatsapp_webhook", "PLATFORM", user, { ...existing, verifyToken });
  return verifyToken;
}
