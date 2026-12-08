import { createInvoiceSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { Company, Invoice, UsageCharge } from "@/server/models";
import { billingCompany, createInvoice } from "@/server/services/billing.service";

/** Invoices: the Company Admin's own company's; the Super Admin's for every company (or ?company=). */
export const GET = authed({ role: "COMPANY_ADMIN" }, async ({ req, user }) => {
  const sp = new URL(req.url).searchParams;
  const company = billingCompany(user, sp.get("company"));
  const filter: Record<string, unknown> = {};
  if (company) filter.company = company;
  const status = sp.get("status");
  if (status && ["UNPAID", "PAID", "VOID"].includes(status)) filter.status = status;
  const items = await Invoice.find(filter)
    .select("number company periodStart periodEnd totalPaise subtotalPaise gstPaise status dueAt paidAt emailedAt emailedTo createdAt payment.method")
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();
  const names = new Map(
    (await Company.find({ _id: { $in: [...new Set(items.map((i) => String(i.company)))] } }).select("name").lean()).map((c) => [String(c._id), c.name]),
  );
  const now = Date.now();
  return {
    items: items.map((i) => ({ ...i, companyName: names.get(String(i.company)) ?? "—", overdue: i.status === "UNPAID" && i.dueAt.getTime() < now })),
  };
});

/** Super Admin: bill a company's unbilled usage now (instead of waiting for the 1st). */
export const POST = authed({ role: "SUPER_ADMIN" }, async ({ req, user }) => {
  const { company } = await parseBody(req, createInvoiceSchema);
  const first = await UsageCharge.findOne({ company, invoice: null }).sort({ createdAt: 1 }).select("createdAt").lean();
  if (!first) throw badRequest("This company has no unbilled usage.");
  const inv = await createInvoice(company, { periodStart: first.createdAt, periodEnd: new Date(), createdBy: user.id });
  if (!inv) throw badRequest("This company has no unbilled usage.");
  await audit(req, user.id, "billing.invoice_create", "invoice", String(inv._id), { number: inv.number, totalPaise: inv.totalPaise });
  return inv;
});
