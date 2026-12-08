import { Types } from "mongoose";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { BILLABLE_KINDS, BILLABLE_META, type BillableKind } from "@/lib/constants";
import { signToken, verifyToken } from "../lib/crypto";
import { HttpError } from "../lib/errors";
import { BillingSettings, Company, Counter, Invoice, UsageCharge, User, type InvoiceDoc } from "../models";
import { sendTemplateEmail } from "./mail.service";

/**
 * Postpaid usage billing. Every billable action (a Lead Search, an email found for a lead, a password-reset
 * email) is recorded against the user's company at the current price. On the 1st of each month the worker
 * bills last month's usage as one invoice per company, emails it with the PDF, and the Company Admin pays it
 * online. A company with an overdue bill can't run paid actions (password reset always works).
 * All amounts are in paise.
 */

const IST_OFFSET_MS = 330 * 60_000;

export const inr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** The PDF's standard fonts have no ₹ glyph. */
const rs = (paise: number) => `Rs. ${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateIn = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const monthIn = (d: Date) => d.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

// ─── Settings ────────────────────────────────────────────────────────────────

export async function billingSettings() {
  const s = await BillingSettings.findOneAndUpdate({ key: "default" }, { $setOnInsert: { key: "default" } }, { upsert: true, returnDocument: "after" }).lean();
  return s!;
}

/** Current price of an action in paise (falls back to the default for actions added after the settings were saved). */
export function priceOf(s: { prices?: Partial<Record<BillableKind, number | null>> | null }, kind: BillableKind) {
  return Math.max(0, Math.round(s.prices?.[kind] ?? BILLABLE_META[kind].defaultPaise));
}

export async function currentPrices() {
  const s = await billingSettings();
  return Object.fromEntries(BILLABLE_KINDS.map((k) => [k, priceOf(s, k)])) as Record<BillableKind, number>;
}

export async function updateBillingSettings(set: Record<string, unknown>) {
  await billingSettings();
  await BillingSettings.updateOne({ key: "default" }, { $set: set });
  return billingSettings();
}

// ─── Charging ────────────────────────────────────────────────────────────────

/** Records a billable action for the user's company. The Super Admin (no company) is never charged. */
export async function chargeUsage(input: { company: string | Types.ObjectId | null | undefined; user?: string | Types.ObjectId | null; kind: BillableKind; quantity?: number; meta?: Record<string, unknown> }) {
  if (!input.company) return null;
  const s = await billingSettings();
  const unit = priceOf(s, input.kind);
  if (!unit) return null;
  const quantity = input.quantity ?? 1;
  return UsageCharge.create({ company: input.company, user: input.user ?? undefined, kind: input.kind, quantity, unitPaise: unit, amountPaise: unit * quantity, meta: input.meta });
}

/** The company's oldest unpaid bill that is past its due date, if any. */
export async function overdueInvoice(company: string | Types.ObjectId | null | undefined) {
  if (!company) return null;
  return Invoice.findOne({ company, status: "UNPAID", dueAt: { $lt: new Date() } }).sort({ dueAt: 1 }).select("number totalPaise dueAt").lean();
}

/** Stops paid actions while the company has an overdue bill. */
export async function assertBillingOk(user: { company: string | null; role: string }) {
  const due = await overdueInvoice(user.company);
  if (!due) return;
  const who = user.role === "COMPANY_ADMIN" ? "Pay it under Billing to continue." : "Ask your Company Admin to pay it under Billing.";
  throw new HttpError(402, `Your company's bill ${due.number} (${inr(due.totalPaise)}) was due on ${dateIn(due.dueAt)}. Lead Search, adding leads and email are paused until it is paid. ${who}`, { code: "bill_overdue" });
}

// ─── Usage summaries ─────────────────────────────────────────────────────────

/** Not-yet-billed usage by kind (this month's running total, plus anything left over). */
export async function unbilledUsage(company?: string | Types.ObjectId | null) {
  const match: Record<string, unknown> = { invoice: null };
  if (company) match.company = new Types.ObjectId(String(company));
  const rows = await UsageCharge.aggregate<{ _id: { company: Types.ObjectId; kind: BillableKind }; quantity: number; amountPaise: number }>([
    { $match: match },
    { $group: { _id: { company: "$company", kind: "$kind" }, quantity: { $sum: "$quantity" }, amountPaise: { $sum: "$amountPaise" } } },
  ]);
  return rows.map((r) => ({ company: String(r._id.company), kind: r._id.kind, quantity: r.quantity, amountPaise: r.amountPaise }));
}

export type UserUsage = { user: string | null; name: string; email: string; role: string; usage: Record<BillableKind, { quantity: number; amountPaise: number }>; totalPaise: number };

/** Who in the company used what: per employee, per action. `match` picks the charges (unbilled, or one invoice's). */
export async function usageByUser(match: Record<string, unknown>): Promise<UserUsage[]> {
  const rows = await UsageCharge.aggregate<{ _id: { user: Types.ObjectId | null; kind: BillableKind }; quantity: number; amountPaise: number }>([
    { $match: match },
    { $group: { _id: { user: { $ifNull: ["$user", null] }, kind: "$kind" }, quantity: { $sum: "$quantity" }, amountPaise: { $sum: "$amountPaise" } } },
  ]);
  const ids = [...new Set(rows.map((r) => r._id.user).filter(Boolean).map(String))];
  const users = new Map((await User.find({ _id: { $in: ids } }).select("name email role").lean()).map((u) => [String(u._id), u]));
  const by = new Map<string, UserUsage>();
  for (const r of rows) {
    const id = r._id.user ? String(r._id.user) : null;
    const key = id ?? "none";
    const u = id ? users.get(id) : undefined;
    const entry =
      by.get(key) ??
      ({
        user: id,
        name: u?.name ?? (id ? "Deleted user" : "Unknown"),
        email: u?.email ?? "",
        role: u?.role ?? "",
        usage: Object.fromEntries(BILLABLE_KINDS.map((k) => [k, { quantity: 0, amountPaise: 0 }])) as UserUsage["usage"],
        totalPaise: 0,
      } satisfies UserUsage);
    entry.usage[r._id.kind] = { quantity: r.quantity, amountPaise: r.amountPaise };
    entry.totalPaise += r.amountPaise;
    by.set(key, entry);
  }
  return [...by.values()].sort((a, b) => b.totalPaise - a.totalPaise || a.name.localeCompare(b.name, "en", { numeric: true }));
}

// ─── Invoices ────────────────────────────────────────────────────────────────

/** First instant of the calendar month (IST) that contains `d`, shifted by `addMonths`. */
export function istMonthStart(d: Date, addMonths = 0) {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + addMonths, 1) - IST_OFFSET_MS);
}

/**
 * End of the due day (IST) for a bill created at `at`: the `day`th of the same month, so a bill made on the 1st
 * is due on the 7th. A bill made later in the month (Bill now) is due on that day of the next month.
 */
export function dueDateFor(at: Date, day: number) {
  const d = Math.min(Math.max(Math.round(day), 1), 28);
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  const endOfDay = (monthOffset: number) => new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + monthOffset, d, 23, 59, 59, 999) - IST_OFFSET_MS);
  const thisMonth = endOfDay(0);
  // At least 3 days to pay.
  return thisMonth.getTime() - at.getTime() >= 3 * 86400_000 ? thisMonth : endOfDay(1);
}

async function nextInvoiceNumber(prefix: string, at: Date) {
  const year = new Date(at.getTime() + IST_OFFSET_MS).getUTCFullYear();
  const c = await Counter.findOneAndUpdate({ _id: `invoice-${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" }).lean();
  return `${prefix || "LLC"}-${year}-${String(c!.seq).padStart(6, "0")}`;
}

/**
 * Bills a company's unbilled usage recorded before `periodEnd` as one invoice and emails it.
 * Returns null when there is nothing to bill.
 */
export async function createInvoice(companyId: string, opts: { periodStart: Date; periodEnd: Date; createdBy?: string; email?: boolean }) {
  const company = await Company.findById(companyId).lean();
  if (!company) throw new HttpError(404, "Company not found");
  const charges = await UsageCharge.find({ company: company._id, invoice: null, createdAt: { $lt: opts.periodEnd } }).select("_id kind quantity unitPaise amountPaise").lean();
  if (!charges.length) return null;

  const s = await billingSettings();
  const grouped = new Map<string, { kind: BillableKind; unitPaise: number; quantity: number; amountPaise: number }>();
  for (const c of charges) {
    const k = `${c.kind}:${c.unitPaise}`;
    const g = grouped.get(k) ?? { kind: c.kind as BillableKind, unitPaise: c.unitPaise, quantity: 0, amountPaise: 0 };
    g.quantity += c.quantity ?? 1;
    g.amountPaise += c.amountPaise;
    grouped.set(k, g);
  }
  const lines = [...grouped.values()]
    .sort((a, b) => BILLABLE_KINDS.indexOf(a.kind) - BILLABLE_KINDS.indexOf(b.kind))
    .map((g) => ({ ...g, description: `${BILLABLE_META[g.kind].label} (${g.quantity} × ${inr(g.unitPaise)})` }));
  const subtotalPaise = lines.reduce((t, l) => t + l.amountPaise, 0);
  const gstPercent = s.gstPercent ?? 0;
  const gstPaise = Math.round((subtotalPaise * gstPercent) / 100);
  const admin = await User.findOne({ company: company._id, role: "COMPANY_ADMIN" }).select("name email").lean();
  const now = new Date();

  const invoice = await Invoice.create({
    number: await nextInvoiceNumber(s.invoicePrefix ?? "LLC", now),
    company: company._id,
    periodStart: opts.periodStart,
    periodEnd: opts.periodEnd,
    lines,
    subtotalPaise,
    gstPercent,
    gstPaise,
    totalPaise: subtotalPaise + gstPaise,
    dueAt: dueDateFor(now, s.dueDay ?? 7),
    seller: s.seller,
    buyer: {
      name: company.billing?.legalName || company.name,
      email: company.billing?.email || admin?.email,
      address: company.billing?.address,
      gstin: company.billing?.gstin,
      phone: company.billing?.phone,
    },
    gstDisplay: s.gstDisplay,
    invoiceNote: s.invoiceNote,
    createdBy: opts.createdBy,
  });
  await UsageCharge.updateMany({ _id: { $in: charges.map((c) => c._id) }, invoice: null }, { $set: { invoice: invoice._id } });
  if (opts.email !== false) await emailInvoice(invoice.toObject() as InvoiceDoc, "bill").catch((e) => console.error("[billing] invoice email failed", invoice.number, e.message));
  return invoice.toObject() as InvoiceDoc;
}

/** The worker's monthly run: bills last month (IST) for every company with usage. Safe to run twice. */
export async function createMonthlyInvoices(now = new Date()) {
  const periodEnd = istMonthStart(now);
  const periodStart = istMonthStart(now, -1);
  const companies = await UsageCharge.distinct("company", { invoice: null, createdAt: { $lt: periodEnd } });
  const created: string[] = [];
  for (const company of companies) {
    if (await Invoice.exists({ company, periodStart, status: { $ne: "VOID" } })) continue;
    const inv = await createInvoice(String(company), { periodStart, periodEnd }).catch((e) => {
      console.error("[billing] monthly invoice failed", String(company), e.message);
      return null;
    });
    if (inv) created.push(inv.number);
  }
  return { period: monthIn(periodStart), created };
}

/** Marks a bill paid (online, offline or by webhook) and emails the receipt. Returns false if it was already settled. */
export async function markInvoicePaid(invoiceId: string | Types.ObjectId, payment: { method: string; reference?: string; razorpayOrderId?: string; razorpayPaymentId?: string; note?: string }) {
  const inv = await Invoice.findOneAndUpdate({ _id: invoiceId, status: "UNPAID" }, { $set: { status: "PAID", paidAt: new Date(), payment } }, { returnDocument: "after" }).lean();
  if (!inv) return false;
  await emailInvoice(inv as unknown as InvoiceDoc, "receipt").catch((e) => console.error("[billing] receipt email failed", inv.number, e.message));
  return true;
}

// ─── Payment link ────────────────────────────────────────────────────────────

const PAY_PURPOSE = "invoice-pay";
const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");

/** A signed link to pay this bill without signing in. It stops working after `days`; then the company pays under Billing. */
export async function payLink(invoiceId: string | Types.ObjectId, days?: number) {
  const d = days ?? (await billingSettings()).payLinkDays ?? 7;
  const expiresAt = new Date(Date.now() + d * 86400_000);
  const token = signToken(`${String(invoiceId)}.${Math.floor(expiresAt.getTime() / 1000)}`, PAY_PURPOSE);
  return { url: `${appUrl()}/pay/${token}`, expiresAt };
}

/** Reads a payment link. null if it was tampered with; `expired` once its time is up. */
export function readPayLink(token: string) {
  const raw = verifyToken(token, PAY_PURPOSE);
  const [id, exp] = raw?.split(".") ?? [];
  if (!id || !exp || !Types.ObjectId.isValid(id)) return null;
  const expiresAt = new Date(Number(exp) * 1000);
  return { invoiceId: id, expiresAt, expired: expiresAt.getTime() < Date.now() };
}

/** The invoice behind a payment link that still works, or an error that says what to do instead. */
export async function invoiceFromPayLink(token: string) {
  const link = readPayLink(token);
  if (!link) throw new HttpError(404, "This payment link isn't valid.");
  if (link.expired) throw new HttpError(410, "This payment link has expired. Sign in and open Billing to pay.", { code: "link_expired" });
  const inv = await Invoice.findById(link.invoiceId).lean();
  if (!inv) throw new HttpError(404, "This payment link isn't valid.");
  return { inv: inv as unknown as InvoiceDoc, link };
}

// ─── Email ───────────────────────────────────────────────────────────────────

function invoiceEmailText(kind: "bill" | "receipt" | "reminder" | "overdue", inv: InvoiceDoc, linkExpires?: Date) {
  const amount = inr(inv.totalPaise);
  const period = monthIn(inv.periodStart);
  const due = dateIn(inv.dueAt);
  const linkNote = linkExpires ? ` The Pay now button works until ${dateIn(linkExpires)}; after that, sign in and open Billing to pay.` : "";
  switch (kind) {
    case "receipt":
      return {
        subject_line: `Payment received: invoice ${inv.number}`,
        message: `We've received your payment of ${amount} for ${period}. Thank you! Your paid invoice is attached for your records.`,
        button_text: "View invoices",
      };
    case "reminder":
      return {
        subject_line: `Reminder: invoice ${inv.number} is due on ${due}`,
        message: `This is a friendly reminder that your bill of ${amount} for ${period} is due on ${due}. After the due date, Lead Search, adding leads and email pause until it is paid.${linkNote}`,
        button_text: "Pay now",
      };
    case "overdue":
      return {
        subject_line: `Overdue: invoice ${inv.number} (${amount})`,
        message: `Your bill of ${amount} for ${period} was due on ${due} and is now overdue. Lead Search, adding leads and email are paused for your company until it is paid. Pay now to continue straight away.${linkNote}`,
        button_text: "Pay now",
      };
    default:
      return {
        subject_line: `Your invoice ${inv.number} for ${period}: ${amount}`,
        message: `Your bill for ${period} is ready. The amount due is ${amount}, payable by ${due}. The invoice PDF is attached.${linkNote}`,
        button_text: "Pay now",
      };
  }
}

export async function emailInvoice(inv: InvoiceDoc, kind: "bill" | "receipt" | "reminder" | "overdue", toOverride?: string) {
  // The company's billing email as it is now (it may have changed since the invoice was made), else the Company Admin.
  const [company, admin] = await Promise.all([
    Company.findById(inv.company).select("billing.email").lean(),
    User.findOne({ company: inv.company, role: "COMPANY_ADMIN" }).select("name email").lean(),
  ]);
  const to = toOverride || company?.billing?.email || admin?.email || inv.buyer?.email;
  if (!to) return false;
  const pdf = await invoicePdf(inv);
  // Bills carry a "Pay now" link that works without signing in; receipts link to Billing.
  const pay = kind !== "receipt" && inv.status === "UNPAID" ? await payLink(inv._id) : null;
  const sent = await sendTemplateEmail({
    templateField: "invoiceTemplateId",
    to: { email: to, name: admin?.name ?? inv.buyer?.name ?? undefined },
    variables: {
      invoice_number: inv.number,
      amount: inr(inv.totalPaise),
      period: monthIn(inv.periodStart),
      date: dateIn(inv.createdAt ?? new Date()),
      due_date: dateIn(inv.dueAt),
      status: { bill: "Due", receipt: "Paid", reminder: "Payment reminder", overdue: "Overdue" }[kind],
      company_name: (inv.seller as { brand?: string } | undefined)?.brand ?? "Laximo Lead CRM",
      link: pay?.url ?? `${appUrl()}/billing`,
      link_expiry: pay ? dateIn(pay.expiresAt) : "",
      // One template serves all four emails, so the wording that differs is filled in here.
      ...invoiceEmailText(kind, inv, pay?.expiresAt),
    },
    attachments: [{ fileName: `${inv.number}.pdf`, content: Buffer.from(pdf), contentType: "application/pdf" }],
  });
  if (sent) await Invoice.updateOne({ _id: inv._id }, { $set: { emailedAt: new Date(), emailedTo: to } });
  return sent;
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

type Seller = { brand?: string; legalName?: string; address?: string; state?: string; gstin?: string; pan?: string; sac?: string; email?: string; phone?: string; website?: string };

function gstRows(inv: InvoiceDoc): [string, number][] {
  if (!inv.gstPaise) return [];
  const p = inv.gstPercent ?? 0;
  if (inv.gstDisplay === "cgst_sgst") {
    const half = Math.round(inv.gstPaise / 2);
    return [
      [`CGST @ ${p / 2}%`, half],
      [`SGST @ ${p / 2}%`, inv.gstPaise - half],
    ];
  }
  return [[`${inv.gstDisplay === "igst" ? "IGST" : "GST"} @ ${p}%`, inv.gstPaise]];
}

/** A4 invoice in the same layout as Laximo Pathshala's: header band, From / Billed to, lines, totals, payment. */
export async function invoicePdf(inv: InvoiceDoc): Promise<Uint8Array> {
  const C: Seller = { brand: "Laximo Lead CRM", legalName: "Laximo Tech Solutions", ...((inv.seller as Seller) ?? {}) };
  const doc = await PDFDocument.create();
  doc.setTitle(`Invoice ${inv.number}`);
  doc.setAuthor(C.legalName ?? "");
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const H = page.getHeight();
  const ink = rgb(0.07, 0.09, 0.15);
  const body = rgb(0.22, 0.25, 0.32);
  const muted = rgb(0.61, 0.64, 0.69);
  // pdf-lib's standard fonts only cover WinAnsi; drop anything else (e.g. emoji, Devanagari) instead of failing.
  const clean = (t: string) => t.replace(/₹\s?/g, "Rs. ").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "");
  const text = (p: PDFPage, t: string, x: number, yTop: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb>; width?: number; align?: "left" | "right" | "center" } = {}) => {
    const size = o.size ?? 9;
    const f = o.f ?? font;
    let y = yTop;
    for (const line of wrap(clean(t), f, size, o.width ?? 500)) {
      const w = f.widthOfTextAtSize(line, size);
      const dx = o.align === "right" ? (o.width ?? 0) - w : o.align === "center" ? ((o.width ?? 0) - w) / 2 : 0;
      p.drawText(line, { x: x + dx, y: H - y - size, size, font: f, color: o.color ?? body });
      y += size + 3;
    }
    return y;
  };

  // Header band
  page.drawRectangle({ x: 0, y: H - 90, width: page.getWidth(), height: 90, color: rgb(0.06, 0.3, 0.36) });
  text(page, C.brand ?? "", 50, 30, { size: 22, f: bold, color: rgb(1, 1, 1) });
  text(page, C.gstin ? "TAX INVOICE" : "INVOICE", 50, 60, { size: 10, color: rgb(1, 1, 1) });
  text(page, `Invoice ${inv.number}`, 350, 30, { size: 10, color: rgb(1, 1, 1), width: 195, align: "right" });
  text(page, `Date ${dateIn(inv.createdAt ?? new Date())}`, 350, 45, { size: 10, color: rgb(1, 1, 1), width: 195, align: "right" });
  text(page, `Period ${monthIn(inv.periodStart)}`, 350, 60, { size: 10, color: rgb(1, 1, 1), width: 195, align: "right" });

  // From / Billed to
  text(page, "From", 50, 112, { size: 10, f: bold, color: ink });
  text(page, "Billed to", 320, 112, { size: 10, f: bold, color: ink });
  const fromEnd = text(page, [C.legalName, C.address, C.gstin && `GSTIN: ${C.gstin}`, C.pan && `PAN: ${C.pan}`, C.email, C.phone, C.website].filter(Boolean).join("\n"), 50, 128, { width: 240 });
  const toEnd = text(page, [inv.buyer?.name, inv.buyer?.address, inv.buyer?.gstin && `GSTIN: ${inv.buyer.gstin}`, inv.buyer?.email, inv.buyer?.phone].filter(Boolean).join("\n"), 320, 128, { width: 225 });

  // Lines
  let y = Math.max(215, fromEnd + 15, toEnd + 15);
  page.drawRectangle({ x: 50, y: H - y - 22, width: 495, height: 22, color: rgb(0.95, 0.96, 0.97) });
  text(page, "Description", 60, y + 7, { f: bold, color: ink });
  text(page, "Amount", 445, y + 7, { f: bold, color: ink, width: 90, align: "right" });
  y += 30;
  for (const l of inv.lines ?? []) {
    const label = C.sac ? `${l.description}\nSAC ${C.sac}` : (l.description ?? "");
    const end = text(page, label, 60, y, { width: 360 });
    text(page, rs(l.amountPaise ?? 0), 445, y, { width: 90, align: "right" });
    y = end + 8;
  }
  page.drawLine({ start: { x: 50, y: H - y }, end: { x: 545, y: H - y }, thickness: 0.7, color: rgb(0.9, 0.91, 0.92) });
  y += 10;
  const row = (label: string, value: string, strong = false) => {
    text(page, label, 300, y, { f: strong ? bold : font, size: strong ? 11 : 9, color: strong ? ink : body, width: 140, align: "right" });
    text(page, value, 445, y, { f: strong ? bold : font, size: strong ? 11 : 9, color: strong ? ink : body, width: 90, align: "right" });
    y += strong ? 20 : 16;
  };
  row("Subtotal", rs(inv.subtotalPaise));
  if (inv.gstPaise) row("Taxable value", rs(inv.subtotalPaise));
  for (const [label, v] of gstRows(inv)) row(label, rs(v));
  row(inv.status === "PAID" ? "Total paid" : "Total due", rs(inv.totalPaise), true);

  y += 16;
  if (inv.status === "PAID") {
    y = text(page, `Payment: ${[inv.payment?.method?.replace(/_/g, " "), inv.payment?.razorpayPaymentId ?? inv.payment?.reference].filter(Boolean).join(" · ")}`, 50, y);
    y = text(page, `Paid on ${dateIn(inv.paidAt ?? new Date())}`, 50, y + 2);
  } else if (inv.status === "VOID") {
    y = text(page, "This invoice has been cancelled.", 50, y, { color: rgb(0.75, 0.1, 0.2) });
  } else {
    y = text(page, `Due by ${dateIn(inv.dueAt)}. Pay online: sign in and open Billing.`, 50, y);
  }
  if (inv.gstPaise && C.state) y = text(page, `Place of supply: ${C.state}`, 50, y + 2);
  if (inv.invoiceNote) y = text(page, inv.invoiceNote, 50, y + 4, { width: 495 });
  const footer = (p: PDFPage) =>
    text(p, `This is a computer generated invoice. ${C.brand} is a unit of ${C.legalName}. Questions: ${C.email ?? ""}`, 50, 790, { size: 8, color: muted, width: 495, align: "center" });
  footer(page);

  // Usage by user: who in the company used what (continues on new pages if long).
  const byUser = inv._id ? await usageByUser({ invoice: inv._id }) : [];
  if (byUser.length) {
    const cols: { kind: BillableKind; x: number; label: string }[] = [
      { kind: "lead_search", x: 255, label: "Searches" },
      { kind: "lead_added", x: 315, label: "Leads" },
      { kind: "email_found", x: 375, label: "Emails" },
      { kind: "password_reset", x: 435, label: "Resets" },
    ];
    let p = page;
    const header = () => {
      p.drawRectangle({ x: 50, y: H - y - 20, width: 495, height: 20, color: rgb(0.95, 0.96, 0.97) });
      text(p, "User", 60, y + 6, { f: bold, size: 8.5, color: ink });
      for (const c of cols) text(p, c.label, c.x, y + 6, { f: bold, size: 8.5, color: ink, width: 55, align: "right" });
      text(p, "Amount", 485, y + 6, { f: bold, size: 8.5, color: ink, width: 50, align: "right" });
      y += 26;
    };
    const newPage = () => {
      p = doc.addPage([595.28, 841.89]);
      footer(p);
      y = 50;
    };
    if (y + 80 > 770) newPage();
    else y += 22;
    text(p, "Usage by user", 50, y, { size: 11, f: bold, color: ink });
    y += 18;
    header();
    for (const u of byUser) {
      if (y + 24 > 770) {
        newPage();
        header();
      }
      text(p, u.name, 60, y, { size: 8.5, color: ink, width: 185 });
      if (u.email) text(p, u.email, 60, y + 11, { size: 7.5, color: muted, width: 185 });
      for (const c of cols) text(p, String(u.usage[c.kind]?.quantity ?? 0), c.x, y, { size: 8.5, width: 55, align: "right" });
      text(p, rs(u.totalPaise), 485, y, { size: 8.5, width: 50, align: "right" });
      y += 24;
    }
    text(p, "Amounts per user are before GST.", 50, y + 2, { size: 7.5, color: muted });
  }
  return doc.save();
}

function wrap(t: string, f: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of t.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) > width && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

// ─── Access ──────────────────────────────────────────────────────────────────

type Viewer = { id: string; role: string; company: string | null };

/** The company whose billing this request is about: the Company Admin's own, or the one the Super Admin picked. */
export function billingCompany(user: Viewer, requested?: string | null) {
  if (user.role === "SUPER_ADMIN") return requested && Types.ObjectId.isValid(requested) ? requested : null;
  if (!user.company) throw new HttpError(403, "Billing is for company accounts.");
  return user.company;
}

/** An invoice the user may see: any for the Super Admin, their own company's for the Company Admin. */
export async function invoiceFor(user: Viewer, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, "Invoice not found");
  const inv = await Invoice.findById(id).lean();
  if (!inv || (user.role !== "SUPER_ADMIN" && String(inv.company) !== user.company)) throw new HttpError(404, "Invoice not found");
  return inv as unknown as InvoiceDoc;
}

/** Super Admin overview: per company, this month's running usage and what is owed. */
export async function billingOverview() {
  const [companies, usage, owed] = await Promise.all([
    Company.find().select("name active").sort({ name: 1 }).lean(),
    unbilledUsage(),
    Invoice.aggregate<{ _id: Types.ObjectId; outstandingPaise: number; overdue: number; unpaid: number }>([
      { $match: { status: "UNPAID" } },
      { $group: { _id: "$company", outstandingPaise: { $sum: "$totalPaise" }, unpaid: { $sum: 1 }, overdue: { $sum: { $cond: [{ $lt: ["$dueAt", new Date()] }, 1, 0] } } } },
    ]),
  ]);
  const owedBy = new Map(owed.map((o) => [String(o._id), o]));
  return companies.map((c) => {
    const id = String(c._id);
    const mine = usage.filter((u) => u.company === id);
    const o = owedBy.get(id);
    return {
      _id: id,
      name: c.name,
      active: c.active,
      usage: Object.fromEntries(BILLABLE_KINDS.map((k) => [k, mine.find((u) => u.kind === k)?.quantity ?? 0])) as Record<BillableKind, number>,
      unbilledPaise: mine.reduce((t, u) => t + u.amountPaise, 0),
      outstandingPaise: o?.outstandingPaise ?? 0,
      unpaid: o?.unpaid ?? 0,
      overdue: o?.overdue ?? 0,
    };
  });
}

// ─── Alerts & reminders ──────────────────────────────────────────────────────

/** For the in-app banner: the company's oldest unpaid bill. */
export async function billAlert(company: string | null) {
  if (!company) return null;
  const inv = await Invoice.findOne({ company, status: "UNPAID" }).sort({ dueAt: 1 }).select("number totalPaise dueAt").lean();
  if (!inv) return null;
  const unpaid = await Invoice.countDocuments({ company, status: "UNPAID" });
  return { _id: String(inv._id), number: inv.number, totalPaise: inv.totalPaise, dueAt: inv.dueAt, overdue: inv.dueAt.getTime() < Date.now(), daysLeft: Math.ceil((inv.dueAt.getTime() - Date.now()) / 86400_000), unpaid };
}

/**
 * Daily (worker): emails a reminder 2 days before the due date and a notice the day the bill becomes overdue.
 * Each goes once per bill.
 */
export async function sendBillReminders(now = new Date()) {
  const soon = new Date(now.getTime() + 2 * 86400_000);
  const due = await Invoice.find({ status: "UNPAID", dueAt: { $lte: soon } }).lean();
  let sent = 0;
  for (const raw of due) {
    const inv = raw as unknown as InvoiceDoc;
    const stage = inv.dueAt.getTime() < now.getTime() ? "overdue" : "before_due";
    if ((inv.reminders ?? []).includes(stage)) continue;
    // Mark first so a slow or failed email isn't retried every day.
    await Invoice.updateOne({ _id: inv._id }, { $addToSet: { reminders: stage } });
    const ok = await emailInvoice(inv, stage === "overdue" ? "overdue" : "reminder").catch((e) => {
      console.error("[billing] reminder failed", inv.number, e.message);
      return false;
    });
    if (ok) sent++;
  }
  return { checked: due.length, sent };
}
