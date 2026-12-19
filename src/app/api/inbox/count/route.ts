import { authed } from "@/server/lib/api";
import { inboxScope } from "@/server/lib/inbox-scope";
import { InboxMessage } from "@/server/models";

/** Unread received mail, for the sidebar badge. */
export const GET = authed({ feature: "email" }, async ({ user }) => ({
  unread: await InboxMessage.countDocuments({ ...(await inboxScope(user)), deletedAt: null, readAt: null }),
}));
