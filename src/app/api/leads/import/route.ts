import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { authed } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { assertBillingOk } from "@/server/services/billing.service";
import { upsertBusinessAsLead } from "@/server/services/lead.service";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;

// Accepts the same headers as the export, plus a few common aliases.
const ALIASES: Record<string, string> = {
  "business name": "name", name: "name", company: "name",
  category: "category", address: "address", city: "city", state: "state", country: "country",
  phone: "phone", "phone number": "phone", mobile: "phone",
  email: "email", "email address": "email",
  website: "website", url: "website",
  "google place id": "googlePlaceId", "place id": "googlePlaceId",
  "google maps url": "googleMapsUrl", rating: "rating", "review count": "reviewCount", reviews: "reviewCount",
};

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (typeof v === "object") {
    if ("text" in v && typeof v.text === "string") return v.text;
    if ("result" in v) return String(v.result ?? "");
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if (v instanceof Date) return v.toISOString();
  }
  return String(v).trim();
}

export const POST = authed({ feature: "leads", notForSuperAdmin: "The Super Admin manages leads but can't add them. Leads are added by each company's team.", rateLimit: { limit: 5, windowSec: 60 } }, async ({ req, user }) => {
  await assertBillingOk(user);
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Attach a .xlsx or .csv file");
  if (file.size > MAX_BYTES) throw badRequest("File is larger than 5 MB");
  const buf = Buffer.from(await file.arrayBuffer());
  const wb = new ExcelJS.Workbook();
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) await wb.csv.read(Readable.from(buf.toString("utf8").replace(/^﻿/, "")));
  else if (name.endsWith(".xlsx")) await wb.xlsx.load(buf as unknown as ArrayBuffer);
  else throw badRequest("Only .xlsx and .csv files are supported");

  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) throw badRequest("The file has no data rows");
  const header = (ws.getRow(1).values as ExcelJS.CellValue[]).map((v) => ALIASES[cellText(v).toLowerCase()] ?? "");
  if (!header.includes("name")) throw badRequest('A "Business Name" column is required');

  const result = { created: 0, merged: 0, alreadyInCrm: 0, skipped: 0, errors: [] as string[] };
  const last = Math.min(ws.rowCount, MAX_ROWS + 1);
  for (let r = 2; r <= last; r++) {
    const values = ws.getRow(r).values as ExcelJS.CellValue[];
    const rec: Record<string, string> = {};
    header.forEach((key, i) => key && (rec[key] = cellText(values[i])));
    if (!rec.name) {
      result.skipped++;
      continue;
    }
    try {
      const o = await upsertBusinessAsLead(
        {
          name: rec.name.slice(0, 200),
          category: rec.category || undefined,
          address: rec.address || undefined,
          city: rec.city || undefined,
          state: rec.state || undefined,
          country: rec.country || undefined,
          phone: rec.phone || undefined,
          email: rec.email || undefined,
          emailSource: rec.email ? "import" : undefined,
          website: rec.website || undefined,
          googlePlaceId: rec.googlePlaceId || undefined,
          googleMapsUrl: rec.googleMapsUrl || undefined,
          rating: rec.rating ? Number(rec.rating) || undefined : undefined,
          reviewCount: rec.reviewCount ? Number(rec.reviewCount) || undefined : undefined,
        },
        { userId: user.id, company: user.company, source: "IMPORT" },
      );
      if (o.outcome === "created") result.created++;
      else if (o.outcome === "merged") result.merged++;
      else result.alreadyInCrm++;
    } catch (e) {
      result.skipped++;
      if (result.errors.length < 10) result.errors.push(`Row ${r}: ${(e as Error).message}`);
    }
  }
  await audit(req, user.id, "leads.import_file", "lead", undefined, { file: file.name, ...result, errors: undefined });
  return result;
});
