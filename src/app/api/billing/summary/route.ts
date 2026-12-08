import { Types } from "mongoose";
import { BILLABLE_KINDS } from "@/lib/constants";
import { authed } from "@/server/lib/api";
import { Company, Invoice } from "@/server/models";
import { billingCompany, billingOverview, billingSettings, currentPrices, istMonthStart, overdueInvoice, unbilledUsage, usageByUser } from "@/server/services/billing.service";
import { paymentsTestMode } from "@/server/services/razorpay.service";

/**
 * Company Admin: this month's running usage, what is owed and the prices.
 * Super Admin: the same for one company (?company=), or the overview of every company.
 */
export const GET = authed({ role: "COMPANY_ADMIN" }, async ({ req, user }) => {
  const s = await billingSettings();
  const prices = await currentPrices();
  const company = billingCompany(user, new URL(req.url).searchParams.get("company"));
  if (!company) return { overview: await billingOverview(), prices, gstPercent: s.gstPercent };

  const [c, usage, unpaid, overdue, byUser] = await Promise.all([
    Company.findById(company).select("name billing").lean(),
    unbilledUsage(company),
    Invoice.aggregate<{ total: number; count: number }>([
      { $match: { company: new Types.ObjectId(company), status: "UNPAID" } },
      { $group: { _id: null, total: { $sum: "$totalPaise" }, count: { $sum: 1 } } },
    ]),
    overdueInvoice(company),
    usageByUser({ company: new Types.ObjectId(company), invoice: null }),
  ]);
  const subtotal = usage.reduce((t, u) => t + u.amountPaise, 0);
  // Prices and per-employee costs are for the Super Admin only; a company sees its total and its bills.
  const platform = user.role === "SUPER_ADMIN";
  return {
    company: c ? { _id: String(c._id), name: c.name, billing: c.billing ?? {} } : null,
    ...(platform && {
      prices,
      usage: BILLABLE_KINDS.map((k) => ({ kind: k, quantity: usage.find((u) => u.kind === k)?.quantity ?? 0, amountPaise: usage.find((u) => u.kind === k)?.amountPaise ?? 0 })),
      byUser,
    }),
    gstPercent: s.gstPercent,
    since: istMonthStart(new Date()),
    unbilledPaise: subtotal,
    unbilledGstPaise: Math.round((subtotal * (s.gstPercent ?? 0)) / 100),
    outstandingPaise: unpaid[0]?.total ?? 0,
    unpaidCount: unpaid[0]?.count ?? 0,
    overdue,
    paymentsTestMode: await paymentsTestMode(),
  };
});
