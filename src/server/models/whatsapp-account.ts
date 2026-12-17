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
    /** The company this number belongs to (set on connect; older numbers fall back to createdBy's company). */
    company: { type: Schema.Types.ObjectId, ref: "Company", default: null },
    /**
     * The employee who owns this number. New chats from unknown customers on this number go to them, and it is
     * their default number when they message a lead. Unset = chats on it start unassigned.
     */
    assignedUser: { type: Schema.Types.ObjectId, ref: "User", default: null },
    /**
     * Who in the company may use a sender the Company Admin added: everyone ("ALL", the default)
     * or only `allowedUsers` ("SELECTED"). Senders a user adds stay theirs alone.
     */
    access: { type: String, enum: ["ALL", "SELECTED"], default: "ALL" },
    allowedUsers: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
  },
  { timestamps: true },
);
whatsappAccountSchema.index({ company: 1 });
whatsappAccountSchema.index({ assignedUser: 1 });

export type WhatsappAccountDoc = InferSchemaType<typeof whatsappAccountSchema> & { _id: Types.ObjectId };
const make = () => model("WhatsappAccount", whatsappAccountSchema, "whatsappAccounts");
export const WhatsappAccount = (models.WhatsappAccount as ReturnType<typeof make>) || make();
