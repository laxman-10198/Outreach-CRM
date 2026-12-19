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
    /** Mail written in the Inbox: every To address (`to` is the first), the Cc / Bcc lists and attachment names. */
    recipients: { type: [String], default: undefined },
    cc: { type: [String], default: undefined },
    bcc: { type: [String], default: undefined },
    attachments: { type: [{ name: String, size: Number, contentType: String, _id: false }], default: undefined },
    /** The RFC 5322 Message-ID we set, so replies (also from Cc'd people) are matched even when the provider id differs. */
    messageIdHeader: String,
    /** Removed from the Inbox's Sent folder (the lead's history keeps it). */
    hiddenAt: Date,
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
campaignMessageSchema.index({ messageIdHeader: 1 }, { sparse: true });
campaignMessageSchema.index({ owner: 1, channel: 1, sentAt: -1 });
campaignMessageSchema.index({ channel: 1, createdAt: -1 });
campaignMessageSchema.index({ owner: 1, createdAt: -1 });
campaignMessageSchema.index({ threadId: 1, repliedAt: 1 }, { sparse: true });

export type CampaignMessageDoc = InferSchemaType<typeof campaignMessageSchema> & { _id: Types.ObjectId };
const make = () => model("CampaignMessage", campaignMessageSchema, "campaignMessages");
export const CampaignMessage = (models.CampaignMessage as ReturnType<typeof make>) || make();
