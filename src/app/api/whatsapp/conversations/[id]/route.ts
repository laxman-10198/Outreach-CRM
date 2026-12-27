import { waConversationPatchSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { conversationDetail, markConversationRead, setArchived } from "@/server/services/conversation.service";

/** A chat and a page of its messages (`?before=<messageId>` for older ones). */
export const GET = authed<{ id: string }>({ feature: "whatsapp" }, async ({ req, user, params }) => {
  const before = new URL(req.url).searchParams.get("before") ?? undefined;
  return conversationDetail(user, params.id, before);
});

/** Mark read, archive / unarchive. (Chats belong to their number: to move them, reassign the number.) */
export const PATCH = authed<{ id: string }>({ feature: "whatsapp", rateLimit: { limit: 120, windowSec: 60 } }, async ({ req, user, params }) => {
  const b = await parseBody(req, waConversationPatchSchema);
  if (b.read) await markConversationRead(user, params.id);
  if (b.archived !== undefined) await setArchived(user, params.id, b.archived);
  return { ok: true };
});
