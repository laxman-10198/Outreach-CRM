import { waConversationQuerySchema } from "@/lib/schemas";
import { authed, parseQuery } from "@/server/lib/api";
import { listConversations } from "@/server/services/conversation.service";

/** WhatsApp inbox: chats the user may see, by folder, with search and filters. */
export const GET = authed({ feature: "whatsapp" }, async ({ req, user }) => {
  const q = parseQuery(req, waConversationQuerySchema);
  return listConversations(user, q);
});
