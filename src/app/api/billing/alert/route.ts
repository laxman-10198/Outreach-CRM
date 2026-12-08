import { authed } from "@/server/lib/api";
import { billAlert } from "@/server/services/billing.service";

/** The unpaid-bill banner for everyone in a company (the Super Admin gets nothing). */
export const GET = authed({}, async ({ user }) => ({ alert: user.role === "SUPER_ADMIN" ? null : await billAlert(user.company) }));
