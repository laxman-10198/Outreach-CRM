import { Types } from "mongoose";
import { authed } from "@/server/lib/api";
import { notFound } from "@/server/lib/errors";
import { WaConversation, WaMessage } from "@/server/models";
import { visibleConversation } from "@/server/services/conversation.service";
import { downloadWhatsappMedia } from "@/server/services/whatsapp.service";

/** Streams a chat attachment from Meta, after checking the user may see the chat. The token never reaches the browser. */
export const GET = authed<{ id: string }>({ feature: "whatsapp", rateLimit: { limit: 120, windowSec: 60 } }, async ({ req, user, params }) => {
  if (!Types.ObjectId.isValid(params.id)) throw notFound();
  const msg = await WaMessage.findById(params.id).select("conversation media").lean();
  if (!msg?.media?.id) throw notFound("Attachment not found");
  await visibleConversation(user, String(msg.conversation));
  const conv = await WaConversation.findById(msg.conversation).select("whatsappAccount").lean();
  const file = await downloadWhatsappMedia(String(conv!.whatsappAccount), msg.media.id);
  const download = new URL(req.url).searchParams.get("download") === "1";
  const name = (msg.media.filename ?? "attachment").replace(/["\r\n]/g, "");
  // Only images/audio/video are shown inline; everything else downloads (no HTML/SVG rendering from our origin).
  const inline = !download && /^(image\/(jpeg|png|webp)|audio\/|video\/)/.test(file.mimeType);
  return new Response(file.body, {
    headers: {
      "Content-Type": inline ? file.mimeType : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      ...(file.size ? { "Content-Length": String(file.size) } : {}),
    },
  });
});
