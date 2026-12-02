import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

const followUpSchema = new Schema(
  {
    lead: { type: Schema.Types.ObjectId, ref: "Lead", required: true, index: true },
    title: { type: String, required: true },
    notes: String,
    dueAt: { type: Date, required: true },
    status: { type: String, enum: ["PENDING", "DONE", "CANCELLED"], default: "PENDING" },
    assignee: { type: Schema.Types.ObjectId, ref: "User" },
    completedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    /** The user whose data this is (the lead's owner). Used to scope what each user can see. */
    owner: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
followUpSchema.index({ status: 1, dueAt: 1 });
followUpSchema.index({ owner: 1, status: 1, dueAt: 1 });

export type FollowUpDoc = InferSchemaType<typeof followUpSchema> & { _id: Types.ObjectId };
const make = () => model("FollowUp", followUpSchema, "followUps");
export const FollowUp = (models.FollowUp as ReturnType<typeof make>) || make();
