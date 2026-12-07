import { Types } from "mongoose";
import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { isSuperAdmin } from "@/server/lib/auth";
import { AuditLog } from "@/server/models";

const q = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(30) });

/** The Super Admin sees the whole audit trail; a Company Admin sees what their company's members did. */
export const GET = authed({ role: "COMPANY_ADMIN" }, async ({ req, user }) => {
  const { page, pageSize } = parseQuery(req, q);
  const filter = isSuperAdmin(user) ? {} : { user: { $in: user.memberIds.map((id) => new Types.ObjectId(id)) } };
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate("user", "name email").lean(),
    isSuperAdmin(user) ? AuditLog.estimatedDocumentCount() : AuditLog.countDocuments(filter),
  ]);
  return { items, total, page, pageSize };
});
