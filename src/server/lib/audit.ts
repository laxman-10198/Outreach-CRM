import type { NextRequest } from "next/server";
import { AuditLog } from "../models";
import { clientIp } from "./rate-limit";

/** Records security-relevant actions. Never throws — auditing must not break the request. */
export async function audit(
  req: NextRequest | null,
  userId: string | undefined,
  action: string,
  resource?: string,
  resourceId?: string,
  meta?: Record<string, unknown>,
) {
  try {
    await AuditLog.create({
      user: userId,
      action,
      resource,
      resourceId,
      meta,
      ip: req ? clientIp(req.headers) : undefined,
      userAgent: req?.headers.get("user-agent")?.slice(0, 300),
    });
  } catch (e) {
    console.error("[audit] failed", e);
  }
}
