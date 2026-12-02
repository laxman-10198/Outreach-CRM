import { z } from "zod";
import { authed, parseQuery } from "@/server/lib/api";
import { AuditLog } from "@/server/models";

const q = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(30) });

export const GET = authed({ role: "SUPER_ADMIN" }, async ({ req }) => {
  const { page, pageSize } = parseQuery(req, q);
  const [items, total] = await Promise.all([
    AuditLog.find().sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate("user", "name email").lean(),
    AuditLog.estimatedDocumentCount(),
  ]);
  return { items, total, page, pageSize };
});
