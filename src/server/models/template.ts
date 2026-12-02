import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { CHANNELS } from "@/lib/constants";

const templateSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    channel: { type: String, enum: CHANNELS, required: true },
    category: String,
    // Email
    subject: String,
    html: String,
    text: String,
    // WhatsApp (synced from Meta; only APPROVED templates can be sent)
    waName: String,
    waLanguage: String,
    waStatus: String,
    waCategory: String,
    waComponents: Schema.Types.Mixed,
    waAccount: { type: Schema.Types.ObjectId, ref: "WhatsappAccount" },
    /** One expression per {{n}} body placeholder, e.g. ["{{business_name}}", "{{city}}"]. */
    bodyParams: [String],
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
templateSchema.index({ channel: 1, name: 1 }, { unique: true });

export type TemplateDoc = InferSchemaType<typeof templateSchema> & { _id: Types.ObjectId };
const make = () => model("Template", templateSchema, "templates");
export const Template = (models.Template as ReturnType<typeof make>) || make();
