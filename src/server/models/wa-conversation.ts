import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

/**
 * One WhatsApp chat: a customer (waId) on one of the company's business numbers.
 * A chat always stays on the number it started on, so replies never go out from a different number.
 */
const waConversationSchema = new Schema(
  {
    company: { type: Schema.Types.ObjectId, ref: "Company", default: null, index: true },
    whatsappAccount: { type: Schema.Types.ObjectId, ref: "WhatsappAccount", required: true },
    /** Denormalised for webhook lookups. */
    phoneNumberId: { type: String, required: true },
    /** Customer number in E.164 ("+15551234567"). */
    waId: { type: String, required: true },
    /** Name from the customer's WhatsApp profile (webhook `contacts[].profile.name`). */
    profileName: String,
    lead: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
    contact: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
    /** The employee who owns the chat. null = unassigned. */
    assignedUser: { type: Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: ["OPEN", "ARCHIVED"], default: "OPEN" },
    archivedAt: Date,
    unreadCount: { type: Number, default: 0 },
    lastMessageAt: Date,
    lastMessagePreview: String,
    lastDirection: { type: String, enum: ["IN", "OUT"] },
    /** Last customer message: opens the 24-hour customer-service window. */
    lastInboundAt: Date,
  },
  { timestamps: true },
);

waConversationSchema.index({ whatsappAccount: 1, waId: 1 }, { unique: true });
waConversationSchema.index({ company: 1, status: 1, lastMessageAt: -1 });
waConversationSchema.index({ assignedUser: 1, status: 1, lastMessageAt: -1 });
waConversationSchema.index({ lead: 1 });
waConversationSchema.index({ phoneNumberId: 1, waId: 1 });

export type WaConversationDoc = InferSchemaType<typeof waConversationSchema> & { _id: Types.ObjectId };
const make = () => model("WaConversation", waConversationSchema, "conversations");
export const WaConversation = (models.WaConversation as ReturnType<typeof make>) || make();
