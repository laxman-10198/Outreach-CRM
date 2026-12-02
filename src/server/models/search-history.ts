import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

const searchHistorySchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    query: String,
    category: String,
    location: { label: String, lat: Number, lng: Number },
    radiusKm: Number,
    resultCount: Number,
    saved: { type: Boolean, default: false },
    name: String,
  },
  { timestamps: true },
);
searchHistorySchema.index({ user: 1, createdAt: -1 });
searchHistorySchema.index({ user: 1, saved: 1 });

export type SearchHistoryDoc = InferSchemaType<typeof searchHistorySchema> & { _id: Types.ObjectId };
const make = () => model("SearchHistory", searchHistorySchema, "searchHistory");
export const SearchHistory = (models.SearchHistory as ReturnType<typeof make>) || make();
