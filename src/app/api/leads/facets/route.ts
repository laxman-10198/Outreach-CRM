import { authed } from "@/server/lib/api";
import { ownerFilter, userParam } from "@/server/lib/scope";
import { Lead } from "@/server/models";

export const GET = authed({}, async ({ req, user }) => {
  const own = ownerFilter(user, "owner", userParam(req));
  const [categories, cities, statuses] = await Promise.all([
    Lead.aggregate([{ $match: { ...own, category: { $nin: [null, ""] } } }, { $group: { _id: "$category", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 50 }]),
    Lead.aggregate([{ $match: { ...own, city: { $nin: [null, ""] } } }, { $group: { _id: "$city", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 50 }]),
    Lead.aggregate([{ $match: own }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  return {
    categories: categories.map((c) => ({ value: c._id as string, count: c.n as number })),
    cities: cities.map((c) => ({ value: c._id as string, count: c.n as number })),
    statuses: Object.fromEntries(statuses.map((s) => [s._id, s.n])),
  };
});
