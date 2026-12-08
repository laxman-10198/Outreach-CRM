import { invoiceActionSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest, HttpError } from "@/server/lib/errors";
import { Invoice, UsageCharge } from "@/server/models";
import { emailInvoice, invoiceFor, markInvoicePaid, usageByUser } from "@/server/services/billing.service";

/** The invoice with what each employee used on it. */
export const GET = authed<{ id: string }>({ role: "COMPANY_ADMIN" }, async ({ user, params }) => {
  const inv = await invoiceFor(user, params.id);
  return { ...inv, byUser: await usageByUser({ invoice: inv._id }) };
});

/** Super Admin: record an offline payment, cancel the bill, or email it again. */
export const PATCH = authed<{ id: string }>({ role: "SUPER_ADMIN" }, async ({ req, user, params }) => {
  const inv = await invoiceFor(user, params.id);
  const b = await parseBody(req, invoiceActionSchema);
  if (b.action === "mark_paid") {
    if (!(await markInvoicePaid(inv._id, { method: b.method, reference: b.reference, note: b.note }))) throw badRequest("Only an unpaid invoice can be marked paid.");
  } else if (b.action === "void") {
    const r = await Invoice.updateOne({ _id: inv._id, status: "UNPAID" }, { $set: { status: "VOID", "payment.note": b.note } });
    if (!r.modifiedCount) throw badRequest("Only an unpaid invoice can be cancelled.");
    // Its usage goes back to unbilled, so it is billed again on the next invoice.
    await UsageCharge.updateMany({ invoice: inv._id }, { $set: { invoice: null } });
  } else {
    if (inv.status === "VOID") throw badRequest("This invoice was cancelled.");
    const sent = await emailInvoice(inv, inv.status === "PAID" ? "receipt" : "bill", b.to || undefined);
    if (!sent) throw new HttpError(503, "Invoice emails aren't set up. Add the MSG91 invoice template ID under Keys & Credentials.");
  }
  await audit(req, user.id, `billing.invoice_${b.action}`, "invoice", String(inv._id), { number: inv.number });
  return { ok: true };
});
