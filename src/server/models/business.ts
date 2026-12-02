import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

/** Only index string values — keeps missing/null fields out of the unique indexes. */
const uniqueWhenString = (field: string) => ({
  unique: true,
  partialFilterExpression: { [field]: { $type: "string" } },
});

const businessSchema = new Schema(
  {
    googlePlaceId: String,
    name: { type: String, required: true, trim: true },
    category: String,
    primaryType: String,
    types: [String],
    address: String,
    city: String,
    state: String,
    country: String,
    countryCode: String,
    postalCode: String,
    location: {
      type: { type: String, enum: ["Point"] },
      coordinates: { type: [Number], default: undefined }, // [lng, lat]
    },
    phone: String,
    internationalPhone: String,
    normalizedPhone: String, // E.164
    email: String,
    normalizedEmail: String,
    emailSource: { type: String, enum: ["google", "website", "manual", "import"] },
    website: String,
    websiteDomain: String,
    rating: Number,
    reviewCount: Number,
    priceLevel: String,
    googleMapsUrl: String,
    photoName: String,
    businessStatus: String,
    serviceOptions: {
      dineIn: Boolean,
      takeout: Boolean,
      delivery: Boolean,
      curbsidePickup: Boolean,
    },
    enrichedAt: Date,
  },
  { timestamps: true },
);

businessSchema.index({ googlePlaceId: 1 }, uniqueWhenString("googlePlaceId"));
businessSchema.index({ normalizedPhone: 1 }, uniqueWhenString("normalizedPhone"));
businessSchema.index({ normalizedEmail: 1 }, uniqueWhenString("normalizedEmail"));
businessSchema.index({ websiteDomain: 1 }, uniqueWhenString("websiteDomain"));
businessSchema.index({ location: "2dsphere" }, { sparse: true });

export type BusinessDoc = InferSchemaType<typeof businessSchema> & { _id: Types.ObjectId };
const make = () => model("Business", businessSchema, "businesses");
export const Business = (models.Business as ReturnType<typeof make>) || make();
