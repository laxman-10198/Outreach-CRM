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
    status: { type: String, enum: ["CONNECTED", "ERROR"], default: "CONNECTED" },
    lastError: String,
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

export type WhatsappAccountDoc = InferSchemaType<typeof whatsappAccountSchema> & { _id: Types.ObjectId };
const make = () => model("WhatsappAccount", whatsappAccountSchema, "whatsappAccounts");
export const WhatsappAccount = (models.WhatsappAccount as ReturnType<typeof make>) || make();
