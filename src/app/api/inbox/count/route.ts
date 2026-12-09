import { authed } from "@/server/lib/api";
import { ownerFilter } from "@/server/lib/scope";
import { InboxMessage } from "@/server/models";

/** Unread lead replies, for the sidebar badge. */
export const GET = authed({ feature: "email" }, async ({ user }) => ({
  unread: await InboxMessage.countDocuments({ ...ownerFilter(user), deletedAt: null, readAt: null }),
}));
