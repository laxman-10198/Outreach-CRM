import { authed } from "@/server/lib/api";

/** The signed-in user, without the company member list (used only server-side for scoping). */
export const GET = authed({}, async ({ user }) => {
  const me: Partial<typeof user> = { ...user };
  delete me.memberIds;
  return { user: me };
});
