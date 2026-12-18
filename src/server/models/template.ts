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
    /** Owning company; null = a platform template from the Super Admin, usable by every company. */
    company: { type: Schema.Types.ObjectId, ref: "Company", default: null },
    /**
     * A personal template: only this employee (and their Company Admin) sees it. null = a team template shared
     * with the whole company (Company Admin's templates, Meta-synced WhatsApp templates, ones the admin shared).
     */
    owner: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
// Names are unique per owner: two employees can each have their own "Follow-up" template.
templateSchema.index({ company: 1, owner: 1, channel: 1, name: 1 }, { unique: true });

export type TemplateDoc = InferSchemaType<typeof templateSchema> & { _id: Types.ObjectId };
const make = () => model("Template", templateSchema, "templates");
export const Template = (models.Template as ReturnType<typeof make>) || make();
