import { Types } from "mongoose";
import { exportSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { requestOwnerFilter } from "@/server/lib/scope";
import { buildLeadQuery } from "@/server/services/lead.service";
import { fileResponse, leadExportRows, toCsv, toXlsx } from "@/server/services/export.service";

/** Export All / Export Selected / Export Filtered → XLSX or CSV. */
export const POST = authed({ feature: "leads", rateLimit: { limit: 10, windowSec: 60 } }, async ({ req, user }) => {
  const { format, scope, ids, filter } = await parseBody(req, exportSchema);
  let query = {};
  if (scope === "selected") {
    if (!ids?.length) throw badRequest("Select at least one lead");
    query = { _id: { $in: ids.map((id) => new Types.ObjectId(id)) } };
  } else if (scope === "filtered") {
    query = buildLeadQuery(filter ?? {});
  }
  const rows = await leadExportRows({ ...query, ...(await requestOwnerFilter(user, req)) });
  await audit(req, user.id, "leads.export", "lead", undefined, { scope, format, rows: rows.length });
  const buf = format === "csv" ? toCsv(rows) : await toXlsx(rows);
  return fileResponse(buf, format, `leads-${scope}`);
});
