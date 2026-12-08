import { leadCreateSchema, leadListQuerySchema } from "@/lib/schemas";
import { authed, parseBody, parseQuery } from "@/server/lib/api";
import { requestOwnerFilter } from "@/server/lib/scope";
import { Lead } from "@/server/models";
import { assertBillingOk } from "@/server/services/billing.service";
import { buildLeadQuery, upsertBusinessAsLead } from "@/server/services/lead.service";

export const GET = authed({}, async ({ req, user }) => {
  const { page, pageSize, sort, dir, ...filter } = parseQuery(req, leadListQuerySchema);
  const query = { ...buildLeadQuery(filter), ...(await requestOwnerFilter(user, req)) };
  const [items, total] = await Promise.all([
    Lead.find(query)
      .sort({ [sort]: dir === "asc" ? 1 : -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .select("-business -notes -__v")
      .populate({ path: "owner", select: "name company", populate: { path: "company", select: "name" } })
      .lean(),
    Lead.countDocuments(query),
  ]);
  return { items, total, page, pageSize };
});

export const POST = authed({ feature: "leads", notForSuperAdmin: "The Super Admin manages leads but can't add them. Leads are added by each company's team." }, async ({ req, user }) => {
  const b = await parseBody(req, leadCreateSchema);
  await assertBillingOk(user);
  const r = await upsertBusinessAsLead({ ...b, emailSource: b.email ? "manual" : undefined }, { userId: user.id, company: user.company, source: "MANUAL" });
  return { leadId: String(r.leadId), outcome: r.outcome };
});
