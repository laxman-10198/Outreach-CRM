import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { NOTIFICATION_TYPES } from "@/lib/constants";

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    company: { type: Schema.Types.ObjectId, ref: "Company", default: null },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    body: String,
    /** In-app path to open, e.g. /leads/<id> or /whatsapp-inbox?c=<id>. */
    link: String,
    /** Collapses repeats: one unread WHATSAPP_MESSAGE notification per chat. */
    key: String,
    readAt: Date,
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ user: 1, key: 1, readAt: 1 });
// Old notifications clear themselves after 90 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });

export type NotificationDoc = InferSchemaType<typeof notificationSchema> & { _id: Types.ObjectId };
const make = () => model("Notification", notificationSchema, "notifications");
export const Notification = (models.Notification as ReturnType<typeof make>) || make();
