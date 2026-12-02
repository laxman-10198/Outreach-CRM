import { authed } from "@/server/lib/api";

export const GET = authed({}, async ({ user }) => ({ user }));
