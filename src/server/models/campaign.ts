import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { CAMPAIGN_STATUSES, CHANNELS } from "@/lib/constants";

const campaignSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    channel: { type: String, enum: CHANNELS, required: true },
    status: { type: String, enum: CAMPAIGN_STATUSES, default: "DRAFT", index: true },
    emailAccount: { type: Schema.Types.ObjectId, ref: "EmailAccount" },
    whatsappAccount: { type: Schema.Types.ObjectId, ref: "WhatsappAccount" },
    template: { type: Schema.Types.ObjectId, ref: "Template", required: true },
    sendingMode: { type: String, enum: ["SEQUENTIAL", "BATCH"], default: "SEQUENTIAL" },
    intervalSeconds: { type: Number, default: 20, min: 5 },
    batchSize: { type: Number, default: 1, min: 1, max: 50 },
    startAt: Date,
    startedAt: Date,
    pausedAt: Date,
    completedAt: Date,
    stoppedAt: Date,
    totalRecipients: { type: Number, default: 0 },
    /** Only the queued tick whose id matches this may advance the campaign. */
    nextJobId: String,
    nextRunAt: Date,
    throttledUntil: Date,
    lastError: String,
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
campaignSchema.index({ createdAt: -1 });
campaignSchema.index({ createdBy: 1, createdAt: -1 });

export type CampaignDoc = InferSchemaType<typeof campaignSchema> & { _id: Types.ObjectId };
const make = () => model("Campaign", campaignSchema, "campaigns");
export const Campaign = (models.Campaign as ReturnType<typeof make>) || make();
