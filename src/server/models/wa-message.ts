import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { WA_MESSAGE_STATUSES, WA_MESSAGE_TYPES } from "@/lib/constants";

/** One message in a WhatsApp chat: from the customer (IN), to the customer (OUT) or an internal staff note (NOTE). */
const waMessageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: "WaConversation", required: true },
    company: { type: Schema.Types.ObjectId, ref: "Company", default: null },
    direction: { type: String, enum: ["IN", "OUT", "NOTE"], required: true },
    type: { type: String, enum: WA_MESSAGE_TYPES, required: true },
    text: String,
    /** Media lives at Meta; it is fetched on demand through /api/whatsapp/media/:id and never stored here. */
    media: {
      id: String,
      mimeType: String,
      filename: String,
      sha256: String,
      caption: String,
    },
    location: { latitude: Number, longitude: Number, name: String, address: String },
    template: { name: String, language: String },
    /** The emoji, for reactions. */
    reaction: String,
    /** wamid of the message this one replies to / reacts to. */
    contextId: String,
    /** WhatsApp message id (wamid). Unset for notes. */
    providerMessageId: String,
    status: { type: String, enum: WA_MESSAGE_STATUSES, required: true },
    error: String,
    sentAt: Date,
    deliveredAt: Date,
    readAt: Date,
    failedAt: Date,
    /** When the customer sent it (inbound) or we created it. */
    at: { type: Date, required: true },
    /** The employee who sent it or wrote the note. */
    sentBy: { type: Schema.Types.ObjectId, ref: "User" },
    /** Sent by the number's auto-reply, not by a person. */
    auto: Boolean,
    /** The outbound campaign/direct send this mirrors, if any. */
    campaignMessage: { type: Schema.Types.ObjectId, ref: "CampaignMessage" },
  },
  { timestamps: true },
);

waMessageSchema.index({ conversation: 1, at: -1 });
waMessageSchema.index({ providerMessageId: 1 }, { unique: true, partialFilterExpression: { providerMessageId: { $type: "string" } } });
waMessageSchema.index({ company: 1, createdAt: -1 });
waMessageSchema.index({ company: 1, direction: 1, status: 1 });

export type WaMessageDoc = InferSchemaType<typeof waMessageSchema> & { _id: Types.ObjectId };
const make = () => model("WaMessage", waMessageSchema, "messages");
export const WaMessage = (models.WaMessage as ReturnType<typeof make>) || make();
