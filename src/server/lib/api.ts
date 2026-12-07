import { connection, type NextRequest } from "next/server";
import type { z } from "zod";
import type { Feature, Role } from "@/lib/constants";
import { requireFeature, requireUser, type SessionUser } from "./auth";
import { connectDB } from "./db";
import { badRequest, forbidden, toErrorResponse } from "./errors";
import { rateLimit } from "./rate-limit";

type Params = Record<string, string | string[]>;

export type Ctx<P extends Params = Record<string, string>> = { req: NextRequest; user: SessionUser; params: P };

type Opts = {
  /** Minimum role. Defaults to USER (any signed-in, unblocked user). */
  role?: Role;
  /** Feature(s) the Company Admin must have enabled for this user — any one of them is enough. */
  feature?: Feature | Feature[];
  /** Company work the Super Admin doesn't do (adding leads, senders): refused for them with this message. */
  notForSuperAdmin?: string;
  /** Per-user limit: requests per window. */
  rateLimit?: { limit: number; windowSec: number; key?: string };
};

/**
 * Wraps an authenticated route handler: DB connect, auth + role check,
 * rate limiting and uniform JSON errors. Return a plain object to send JSON,
 * or a Response for anything else (files, redirects).
 */
export function authed<P extends Params = Record<string, string>>(
  opts: Opts,
  fn: (ctx: Ctx<P>) => Promise<unknown>,
) {
  return async (req: NextRequest, route: { params: Promise<P> }) => {
    // Outside the try: during build, connection() intentionally rejects to stop prerendering.
    await connection(); // API handlers are always request-time
    try {
      await connectDB();
      const user = await requireUser(req, opts.role ?? "USER");
      if (opts.feature) requireFeature(user, opts.feature);
      if (opts.notForSuperAdmin && user.role === "SUPER_ADMIN") throw forbidden(opts.notForSuperAdmin);
      if (opts.rateLimit) {
        const key = opts.rateLimit.key ?? new URL(req.url).pathname;
        await rateLimit(`${key}:${user.id}`, opts.rateLimit.limit, opts.rateLimit.windowSec);
      }
      const params = (route?.params ? await route.params : {}) as P;
      const result = await fn({ req, user, params });
      if (result instanceof Response) return result;
      return Response.json(result ?? { ok: true });
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

/** Same as `authed` but without authentication (webhooks, tracking, login). */
export function open<P extends Params = Record<string, string>>(
  fn: (ctx: { req: NextRequest; params: P }) => Promise<unknown>,
) {
  return async (req: NextRequest, route: { params: Promise<P> }) => {
    await connection();
    try {
      await connectDB();
      const params = (route?.params ? await route.params : {}) as P;
      const result = await fn({ req, params });
      if (result instanceof Response) return result;
      return Response.json(result ?? { ok: true });
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

export async function parseBody<T extends z.ZodType>(req: NextRequest, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw badRequest("Request body must be valid JSON");
  }
  return schema.parse(json);
}

export function parseQuery<T extends z.ZodType>(req: NextRequest, schema: T): z.infer<T> {
  return schema.parse(Object.fromEntries(new URL(req.url).searchParams));
}
