import { z } from "zod";

/**
 * Server-only environment. Parsed lazily so `next build` works without secrets;
 * the first request that needs a variable fails loudly if it's missing.
 * Never import this file from client components.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "ENCRYPTION_KEY must be 32 bytes, base64-encoded"),

  GOOGLE_PLACES_API_KEY: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_OAUTH_REDIRECT_URI: z.string().optional(),
  GMAIL_REPLY_TRACKING: z.stringbool().default(false),

  WHATSAPP_GRAPH_VERSION: z.string().default("v23.0"),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),

  EMAIL_WEBHOOK_SECRET: z.string().optional(),
  ENABLE_EMAIL_ENRICHMENT: z.stringbool().default(true),
  DEFAULT_PHONE_REGION: z.string().length(2).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  • ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid server environment:\n${details}`);
  }
  cached = parsed.data;
  return cached;
}

export const isProd = () => process.env.NODE_ENV === "production";

/** Which integrations are configured — exposes booleans only, never values. */
export function integrationStatus() {
  const e = process.env;
  return {
    googlePlaces: Boolean(e.GOOGLE_PLACES_API_KEY),
    gmailOAuth: Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET),
    whatsappWebhook: Boolean(e.WHATSAPP_APP_SECRET && e.WHATSAPP_VERIFY_TOKEN),
    emailWebhook: Boolean(e.EMAIL_WEBHOOK_SECRET),
    emailEnrichment: e.ENABLE_EMAIL_ENRICHMENT !== "false",
  };
}
