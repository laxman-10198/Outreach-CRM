import { waSendSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { badRequest } from "@/server/lib/errors";
import { mediaKindFor } from "@/server/lib/whatsapp-rules";
import { sendFromConversation } from "@/server/services/conversation.service";

/**
 * Send in a chat: JSON for text / template / internal note, multipart (file, caption, replyTo) for attachments.
 * Always goes out from the chat's own WhatsApp number.
 */
export const POST = authed<{ id: string }>({ feature: "whatsapp", rateLimit: { limit: 40, windowSec: 60 } }, async ({ req, user, params }) => {
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw badRequest("Attach a file");
    const check = mediaKindFor(file.type, file.size);
    if ("error" in check) throw badRequest(check.error);
    const caption = String(form?.get("caption") ?? "").trim().slice(0, 1024) || undefined;
    const replyTo = String(form?.get("replyTo") ?? "").slice(0, 200) || undefined;
    return sendFromConversation(user, params.id, { type: "media", file, caption, replyTo, kind: check.kind });
  }
  const b = await parseBody(req, waSendSchema);
  return sendFromConversation(user, params.id, b);
});
