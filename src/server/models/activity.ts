import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { ACTIVITY_TYPES, CHANNELS } from "@/lib/constants";

const activitySchema = new Schema(
  {
    lead: { type: Schema.Types.ObjectId, ref: "Lead" },
    business: { type: Schema.Types.ObjectId, ref: "Business" },
    type: { type: String, enum: ACTIVITY_TYPES, required: true },
    title: { type: String, required: true },
    description: String,
    channel: { type: String, enum: CHANNELS },
    campaign: { type: Schema.Types.ObjectId, ref: "Campaign" },
    message: { type: Schema.Types.ObjectId, ref: "CampaignMessage" },
    user: { type: Schema.Types.ObjectId, ref: "User" },
    /** The user whose data this is (the lead's owner). Used to scope what each user can see. */
    owner: { type: Schema.Types.ObjectId, ref: "User" },
    meta: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
activitySchema.index({ lead: 1, createdAt: -1 });
activitySchema.index({ createdAt: -1 });
activitySchema.index({ owner: 1, createdAt: -1 });
activitySchema.index({ type: 1, createdAt: -1 });

export type ActivityDoc = InferSchemaType<typeof activitySchema> & { _id: Types.ObjectId };
const make = () => model("Activity", activitySchema, "activities");
export const Activity = (models.Activity as ReturnType<typeof make>) || make();
