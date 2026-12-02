import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { CHANNELS, MESSAGE_STATUSES } from "@/lib/constants";

/** One outbound message — part of a campaign, or a direct one-to-one send (campaign unset). */
const campaignMessageSchema = new Schema(
  {
    campaign: { type: Schema.Types.ObjectId, ref: "Campaign" },
    kind: { type: String, enum: ["CAMPAIGN", "DIRECT"], required: true },
    channel: { type: String, enum: CHANNELS, required: true },
    lead: { type: Schema.Types.ObjectId, ref: "Lead", required: true, index: true },
    contact: { type: Schema.Types.ObjectId, ref: "Contact" },
    emailAccount: { type: Schema.Types.ObjectId, ref: "EmailAccount" },
    whatsappAccount: { type: Schema.Types.ObjectId, ref: "WhatsappAccount" },
    template: { type: Schema.Types.ObjectId, ref: "Template" },
    order: { type: Number, default: 0 },
    to: String,
    subject: String,
    html: String,
    text: String,
    status: { type: String, enum: MESSAGE_STATUSES, default: "PENDING" },
    attempts: { type: Number, default: 0 },
    providerMessageId: String,
    threadId: String,
    error: String,
    scheduledAt: Date,
    processingAt: Date,
    sentAt: Date,
    deliveredAt: Date,
    readAt: Date,
    openedAt: Date,
    repliedAt: Date,
    failedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    /** The user whose data this is (the lead's owner). Used to scope what each user can see. */
    owner: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

campaignMessageSchema.index({ campaign: 1, status: 1, order: 1 });
campaignMessageSchema.index({ campaign: 1, lead: 1 }, { unique: true, partialFilterExpression: { kind: "CAMPAIGN" } });
campaignMessageSchema.index({ providerMessageId: 1 }, { sparse: true });
campaignMessageSchema.index({ channel: 1, createdAt: -1 });
campaignMessageSchema.index({ owner: 1, createdAt: -1 });
campaignMessageSchema.index({ threadId: 1, repliedAt: 1 }, { sparse: true });

export type CampaignMessageDoc = InferSchemaType<typeof campaignMessageSchema> & { _id: Types.ObjectId };
const make = () => model("CampaignMessage", campaignMessageSchema, "campaignMessages");
export const CampaignMessage = (models.CampaignMessage as ReturnType<typeof make>) || make();
