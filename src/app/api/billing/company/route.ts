import { companyBillingSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest, notFound } from "@/server/lib/errors";
import { Company } from "@/server/models";
import { billingCompany } from "@/server/services/billing.service";

/** The company's "Billed to" details for invoices. Company Admin: their own; Super Admin: ?company=. */
export const PUT = authed({ role: "COMPANY_ADMIN" }, async ({ req, user }) => {
  const company = billingCompany(user, new URL(req.url).searchParams.get("company"));
  if (!company) throw badRequest("Pick a company");
  const b = await parseBody(req, companyBillingSchema);
  if (!(await Company.updateOne({ _id: company }, { $set: { billing: b } })).matchedCount) throw notFound("Company not found");
  await audit(req, user.id, "billing.company_details", "company", company);
  return { ok: true };
});
