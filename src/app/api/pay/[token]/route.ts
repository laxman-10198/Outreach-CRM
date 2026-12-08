import { BILLABLE_META, type BillableKind } from "@/lib/constants";
import { open } from "@/server/lib/api";
import { clientIp, rateLimit } from "@/server/lib/rate-limit";
import { Company, Invoice } from "@/server/models";
import { readPayLink } from "@/server/services/billing.service";
import { paymentsTestMode } from "@/server/services/razorpay.service";

/** Public: what the "Pay now" link in an invoice email shows. No sign-in; the signed link is the key. */
export const GET = open<{ token: string }>(async ({ req, params }) => {
  await rateLimit(`pay-view:${clientIp(req.headers)}`, 60, 60);
  const link = readPayLink(params.token);
  if (!link) return Response.json({ error: "This payment link isn't valid." }, { status: 404 });
  const inv = await Invoice.findById(link.invoiceId).select("number company periodStart lines subtotalPaise gstPercent gstPaise totalPaise status dueAt paidAt seller buyer createdAt").lean();
  if (!inv) return Response.json({ error: "This payment link isn't valid." }, { status: 404 });
  const base = { number: inv.number, status: inv.status, totalPaise: inv.totalPaise, expired: link.expired, expiresAt: link.expiresAt, brand: (inv.seller as { brand?: string } | undefined)?.brand ?? "Laximo Lead CRM" };
  // Once the link has expired, only say so: the details are behind sign-in.
  if (link.expired) return base;
  const company = await Company.findById(inv.company).select("name").lean();
  return {
    ...base,
    company: inv.buyer?.name || company?.name,
    periodStart: inv.periodStart,
    date: inv.createdAt,
    dueAt: inv.dueAt,
    paidAt: inv.paidAt,
    lines: (inv.lines ?? []).map((l) => ({ label: BILLABLE_META[l.kind as BillableKind]?.label ?? l.description, quantity: l.quantity, unitPaise: l.unitPaise, amountPaise: l.amountPaise })),
    subtotalPaise: inv.subtotalPaise,
    gstPercent: inv.gstPercent,
    gstPaise: inv.gstPaise,
    testMode: await paymentsTestMode(),
  };
});
