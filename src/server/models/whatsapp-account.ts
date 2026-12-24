import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

const whatsappAccountSchema = new Schema(
  {
    name: { type: String, required: true },
    phoneNumberId: { type: String, required: true, unique: true },
    wabaId: { type: String, required: true },
    displayPhone: String,
    /** Encrypted system-user access token. Never returned by the API. */
    accessToken: { type: String, required: true, select: false },
    /** Your own cap, kept at or below your Meta messaging tier. */
    dailyLimit: { type: Number, default: 250 },
    active: { type: Boolean, default: true },
    /** Automatic replies sent by the webhook (see auto-reply.service). Off until the Company Admin sets them up. */
    autoReply: {
      enabled: { type: Boolean, default: false },
      greeting: String,
      options: { type: [{ _id: false, key: String, reply: String }], default: undefined },
    },
    status: { type: String, enum: ["CONNECTED", "ERROR"], default: "CONNECTED" },
    lastError: String,
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    /** The company this number belongs to (set on connect; older numbers fall back to createdBy's company). */
    company: { type: Schema.Types.ObjectId, ref: "Company", default: null },
    // Who sends from this number lives in WaNumberAssignment (many employees per number, one number per employee).
    // Older records may still hold `assignedUser` / `access` / `allowedUsers`: scripts/migrate-wa-assignments.ts reads them.
  },
  { timestamps: true },
);
whatsappAccountSchema.index({ company: 1 });

export type WhatsappAccountDoc = InferSchemaType<typeof whatsappAccountSchema> & { _id: Types.ObjectId };
const make = () => model("WhatsappAccount", whatsappAccountSchema, "whatsappAccounts");
export const WhatsappAccount = (models.WhatsappAccount as ReturnType<typeof make>) || make();
