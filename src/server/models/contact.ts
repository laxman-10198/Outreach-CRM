import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

const contactSchema = new Schema(
  {
    lead: { type: Schema.Types.ObjectId, ref: "Lead", required: true, index: true },
    business: { type: Schema.Types.ObjectId, ref: "Business" },
    name: String,
    title: String,
    email: String,
    normalizedEmail: { type: String, index: true },
    phone: String,
    normalizedPhone: { type: String, index: true },
    isPrimary: { type: Boolean, default: false },
    emailOptOut: { type: Boolean, default: false },
    whatsappOptOut: { type: Boolean, default: false },
    optOutAt: Date,
    /** WhatsApp consent record: when and how the contact agreed to be messaged. */
    whatsappOptInAt: Date,
    whatsappOptInSource: { type: String, enum: ["CUSTOMER_MESSAGE", "WEBSITE_FORM", "IMPORT", "VERBAL", "KEYWORD", "OTHER"] },
    /** Last inbound WhatsApp message — opens the 24h customer-service window. */
    lastInboundWhatsAppAt: Date,
  },
  { timestamps: true },
);

export type ContactDoc = InferSchemaType<typeof contactSchema> & { _id: Types.ObjectId };
const make = () => model("Contact", contactSchema, "contacts");
export const Contact = (models.Contact as ReturnType<typeof make>) || make();
