import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

/**
 * Which employee sends from which company WhatsApp number.
 * - Many employees may share one number.
 * - An employee has at most one active number: enforced by the unique partial index below, so two admins
 *   assigning at the same moment can't break the rule.
 * Removed / moved assignments are kept (active: false) as history.
 */
const waNumberAssignmentSchema = new Schema(
  {
    company: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    whatsappAccount: { type: Schema.Types.ObjectId, ref: "WhatsappAccount", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    active: { type: Boolean, default: true },
    assignedAt: { type: Date, default: () => new Date() },
    assignedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    removedAt: Date,
    removedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

waNumberAssignmentSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_number_per_employee" });
waNumberAssignmentSchema.index({ whatsappAccount: 1, active: 1 });
waNumberAssignmentSchema.index({ company: 1, active: 1 });

export type WaNumberAssignmentDoc = InferSchemaType<typeof waNumberAssignmentSchema> & { _id: Types.ObjectId };
const make = () => model("WaNumberAssignment", waNumberAssignmentSchema, "whatsappNumberAssignments");
export const WaNumberAssignment = (models.WaNumberAssignment as ReturnType<typeof make>) || make();
