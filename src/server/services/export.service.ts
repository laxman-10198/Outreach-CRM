import ExcelJS from "exceljs";
import type { QueryFilter } from "mongoose";
import { format } from "date-fns";
import { Lead, type LeadDoc } from "../models";

export const EXPORT_COLUMNS = [
  { key: "name", header: "Business Name", width: 34 },
  { key: "category", header: "Category", width: 18 },
  { key: "address", header: "Address", width: 44 },
  { key: "city", header: "City", width: 16 },
  { key: "state", header: "State", width: 12 },
  { key: "country", header: "Country", width: 16 },
  { key: "phone", header: "Phone", width: 18 },
  { key: "email", header: "Email", width: 28 },
  { key: "website", header: "Website", width: 30 },
  { key: "googlePlaceId", header: "Google Place ID", width: 30 },
  { key: "googleMapsUrl", header: "Google Maps URL", width: 40 },
  { key: "rating", header: "Rating", width: 8 },
  { key: "reviewCount", header: "Review Count", width: 12 },
  { key: "status", header: "Lead Status", width: 16 },
  { key: "createdAt", header: "Created Date", width: 18 },
] as const;

export type ExportRow = Partial<Record<(typeof EXPORT_COLUMNS)[number]["key"], string | number | undefined>>;

const MAX_ROWS = 50_000;

export async function leadExportRows(filter: QueryFilter<LeadDoc>): Promise<ExportRow[]> {
  const rows = await Lead.aggregate([
    { $match: filter },
    { $sort: { createdAt: -1 } },
    { $limit: MAX_ROWS },
    { $lookup: { from: "businesses", localField: "business", foreignField: "_id", as: "b" } },
    { $unwind: { path: "$b", preserveNullAndEmptyArrays: true } },
  ]);
  return rows.map((l) => ({
    name: l.name,
    category: l.category,
    address: l.b?.address,
    city: l.city,
    state: l.state,
    country: l.country,
    phone: l.phone,
    email: l.email,
    website: l.website,
    googlePlaceId: l.b?.googlePlaceId,
    googleMapsUrl: l.b?.googleMapsUrl,
    rating: l.rating,
    reviewCount: l.reviewCount,
    status: l.status,
    createdAt: l.createdAt ? format(new Date(l.createdAt), "yyyy-MM-dd HH:mm") : undefined,
  }));
}

/** Strips leading characters that spreadsheet apps would evaluate as a formula (CSV/formula injection). */
const safeCell = (v: unknown) => {
  if (v === undefined || v === null) return "";
  if (typeof v === "number") return v;
  const s = String(v);
  // Phone numbers like "+1 212 555 0100" are safe; anything else starting with a formula trigger is escaped.
  if (/^[+-][\d\s().-]+$/.test(s)) return s;
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

export async function toXlsx(rows: ExportRow[], sheetName = "Leads"): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Lead Generation CRM";
  wb.created = new Date();
  const ws = wb.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = EXPORT_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  for (const r of rows) ws.addRow(Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, safeCell(r[c.key])])));
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
  header.alignment = { vertical: "middle" };
  header.height = 22;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: EXPORT_COLUMNS.length } };
  ws.getColumn("website").eachCell((cell, i) => {
    if (i > 1 && typeof cell.value === "string" && cell.value.startsWith("http")) cell.value = { text: cell.value, hyperlink: cell.value };
  });
  ws.getColumn("googleMapsUrl").eachCell((cell, i) => {
    if (i > 1 && typeof cell.value === "string" && cell.value.startsWith("http")) cell.value = { text: cell.value, hyperlink: cell.value };
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toCsv(rows: ExportRow[]): Buffer {
  const esc = (v: unknown) => {
    const s = String(safeCell(v));
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [EXPORT_COLUMNS.map((c) => esc(c.header)).join(",")];
  for (const r of rows) lines.push(EXPORT_COLUMNS.map((c) => esc(r[c.key])).join(","));
  return Buffer.from("﻿" + lines.join("\r\n"), "utf8"); // BOM so Excel reads UTF-8
}

export function fileResponse(buf: Buffer, fmt: "xlsx" | "csv", baseName: string) {
  const name = `${baseName}-${format(new Date(), "yyyyMMdd-HHmm")}.${fmt}`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": fmt === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
