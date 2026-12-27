import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

const emailAccountSchema = new Schema(
  {
    type: { type: String, enum: ["GMAIL", "SMTP"], required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: String,
    replyTo: String,
    /** AES-256-GCM encrypted JSON: OAuth tokens (GMAIL) or host/port/user/pass (SMTP). Never returned by the API. */
    credentials: { type: String, required: true, select: false },
    /** Your own cap, kept at or below the provider's sending limit. */
    dailyLimit: { type: Number, default: 400 },
    active: { type: Boolean, default: true },
    status: { type: String, enum: ["CONNECTED", "ERROR"], default: "CONNECTED" },
    lastError: String,
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    /** The one employee who sends and receives through this mailbox (null = not assigned). An employee has at most one. */
    assignedUser: { type: Schema.Types.ObjectId, ref: "User", default: null },
    /** Reading lead replies into the CRM Inbox (IMAP for SMTP senders, the Gmail API for Gmail). */
    inbox: {
      enabled: { type: Boolean, default: true },
      /** What the Inbox brings in: every email in the mailbox ("ALL"), or only replies from leads ("LEADS"). */
      scope: { type: String, enum: ["ALL", "LEADS"], default: "ALL" },
      /** The scope the sync cursor was last started for; when it changes, the last 14 days are read again. */
      scopeApplied: String,
      lastSyncAt: Date,
      /** Highest IMAP UID already looked at, valid while the folder's UIDVALIDITY stays the same. */
      lastUid: Number,
      uidValidity: String,
      /** Gmail: newest message time already looked at (ms). */
      gmailAfter: Number,
      error: String,
    },
  },
  { timestamps: true },
);
emailAccountSchema.index({ assignedUser: 1 }, { unique: true, partialFilterExpression: { assignedUser: { $type: "objectId" } }, name: "one_mailbox_per_employee" });

export type EmailAccountDoc = InferSchemaType<typeof emailAccountSchema> & { _id: Types.ObjectId };
const make = () => model("EmailAccount", emailAccountSchema, "emailAccounts");
export const EmailAccount = (models.EmailAccount as ReturnType<typeof make>) || make();
