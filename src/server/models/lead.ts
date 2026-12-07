import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { LEAD_STATUSES } from "@/lib/constants";

const leadSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    // Denormalised from the business for fast list filtering/search. Kept in sync by lead.service.
    name: { type: String, required: true },
    category: String,
    city: String,
    state: String,
    country: String,
    phone: String,
    email: String,
    website: String,
    rating: Number,
    reviewCount: Number,
    /** Google Places photo of the business (served through /api/places/photo). */
    photoName: String,

    status: { type: String, enum: LEAD_STATUSES, default: "NEW", index: true },
    score: { type: Number, default: 0 },
    tags: [String],
    notes: String,
    source: { type: String, enum: ["GOOGLE_PLACES", "IMPORT", "MANUAL"], default: "GOOGLE_PLACES" },
    owner: { type: Schema.Types.ObjectId, ref: "User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    lastContactedAt: Date,
    lastActivityAt: Date,
    convertedAt: Date,
  },
  { timestamps: true },
);

// Each user has their own lead for a business; the business record itself is shared de-dup memory.
leadSchema.index({ business: 1, owner: 1 }, { unique: true });
leadSchema.index({ owner: 1, createdAt: -1 });
leadSchema.index({ createdAt: -1 });
leadSchema.index({ status: 1, createdAt: -1 });
leadSchema.index({ city: 1 });
leadSchema.index({ category: 1 });
leadSchema.index(
  { name: "text", email: "text", phone: "text", city: "text", category: "text" },
  { weights: { name: 5, email: 3, phone: 3 } },
);

export type LeadDoc = InferSchemaType<typeof leadSchema> & { _id: Types.ObjectId };
const make = () => model("Lead", leadSchema, "leads");
export const Lead = (models.Lead as ReturnType<typeof make>) || make();
