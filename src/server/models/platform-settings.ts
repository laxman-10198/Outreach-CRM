import { Schema, model, models, type InferSchemaType } from "mongoose";

/** Platform-wide choices made by the Super Admin (one document, key "default"). */
const platformSettingsSchema = new Schema(
  {
    key: { type: String, default: "default", unique: true },
    /** Which service sends system emails (password-reset codes, invoices). null = automatic: SMTP if set up, else MSG91. */
    systemEmailProvider: { type: String, enum: ["smtp", "msg91", null], default: null },
  },
  { timestamps: true },
);
export type PlatformSettingsDoc = InferSchemaType<typeof platformSettingsSchema>;
const make = () => model("PlatformSettings", platformSettingsSchema, "platformSettings");
export const PlatformSettings = (models.PlatformSettings as ReturnType<typeof make>) || make();
