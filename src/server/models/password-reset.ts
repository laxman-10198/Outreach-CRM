import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

/** A password-reset code sent by email. Only its hash is kept; it works once and expires on its own. */
const passwordResetSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: true, lowercase: true, index: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    usedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type PasswordResetDoc = InferSchemaType<typeof passwordResetSchema> & { _id: Types.ObjectId; createdAt: Date };
const make = () => model("PasswordReset", passwordResetSchema, "passwordResets");
export const PasswordReset = (models.PasswordReset as ReturnType<typeof make>) || make();
