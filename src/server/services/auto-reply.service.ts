import { windowState } from "../lib/whatsapp-rules";
import { pickAutoReply } from "../lib/wa-auto-reply";
import { Lead, WaConversation, WaMessage, WhatsappAccount } from "../models";
import { isOptedOut, recordOutbound } from "./conversation.service";
import { sendWhatsappText } from "./whatsapp.service";

/**
 * Automatic answer to a customer message the webhook just stored: the greeting for a first-time customer,
 * or the answer for the menu number they replied with. The chat stays unread, so the team still follows up.
 * Call once per new message (the webhook drops Meta's duplicates before this).
 */
export async function sendAutoReply(inboundMessageId: string) {
  const msg = await WaMessage.findOne({ providerMessageId: inboundMessageId, direction: "IN" }).lean();
  if (!msg || msg.type === "reaction") return null;
  const conv = await WaConversation.findById(msg.conversation).lean();
  if (!conv) return null;
  const account = await WhatsappAccount.findById(conv.whatsappAccount).select("active autoReply").lean();
  if (!account?.active || !account.autoReply?.enabled) return null;

  const [earlier, lastOut] = await Promise.all([
    WaMessage.exists({ conversation: conv._id, direction: "IN", type: { $ne: "reaction" }, _id: { $lt: msg._id } }),
    WaMessage.findOne({ conversation: conv._id, direction: "OUT" }).sort({ at: -1, _id: -1 }).select("auto").lean(),
  ]);
  const reply = pickAutoReply(account.autoReply, { text: msg.text, isFirst: !earlier, lastOutboundWasAuto: !!lastOut?.auto });
  if (!reply) return null;

  // Meta can deliver a webhook late; free text is only allowed within 24 hours of the message.
  if (!windowState(msg.at).open) return null;
  if (/^\s*(stop|unsubscribe|opt[\s-]?out)\s*$/i.test(msg.text ?? "") || (await isOptedOut(conv.company, conv.waId))) return null;
  if (conv.lead && (await Lead.exists({ _id: conv.lead, status: "DO_NOT_CONTACT" }))) return null;

  try {
    const { providerMessageId } = await sendWhatsappText(String(account._id), conv.waId, reply.text);
    await recordOutbound(conv, { type: "text", text: reply.text, providerMessageId, auto: true });
  } catch (e) {
    // Shown in the chat as a failed message, so the team can see the customer got no answer.
    await recordOutbound(conv, { type: "text", text: reply.text, status: "FAILED", error: (e as Error).message, auto: true });
    return null;
  }
  return reply.kind;
}
