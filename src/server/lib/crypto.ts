import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "./env";

const key = () => Buffer.from(env().ENCRYPTION_KEY, "base64");

/** AES-256-GCM. Output: v1.<iv>.<tag>.<ciphertext> (base64url parts). */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(".");
}

export function decrypt(payload: string): string {
  const [v, iv, tag, ct] = payload.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Malformed encrypted value");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}

export function encryptJSON(value: unknown) {
  return encrypt(JSON.stringify(value));
}
export function decryptJSON<T>(payload: string): T {
  return JSON.parse(decrypt(payload)) as T;
}

export function hmacHex(secret: string, data: string | Buffer) {
  return createHmac("sha256", secret).update(data).digest("hex");
}

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Compact signed token for public links (unsubscribe, open pixel).
 * Format: <base64url(payload)>.<hmac>. Not encrypted — don't put secrets in it.
 */
export function signToken(payload: string, purpose: string) {
  const body = Buffer.from(payload).toString("base64url");
  const sig = createHmac("sha256", env().JWT_SECRET).update(`${purpose}:${body}`).digest("base64url").slice(0, 32);
  return `${body}.${sig}`;
}

export function verifyToken(token: string, purpose: string): string | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", env().JWT_SECRET).update(`${purpose}:${body}`).digest("base64url").slice(0, 32);
  if (!safeEqual(sig, expected)) return null;
  return Buffer.from(body, "base64url").toString("utf8");
}
