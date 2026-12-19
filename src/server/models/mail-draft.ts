import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

/**
 * An unfinished email from the Inbox's compose window, saved as it is written (Drafts folder).
 * Personal: only the person who wrote it sees it. Attachments aren't kept; they are added when sending.
 */
const mailDraftSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    mode: { type: String, enum: ["new", "reply", "reply_all", "forward"], default: "new" },
    sourceKind: { type: String, enum: ["in", "out"] },
    sourceId: { type: Schema.Types.ObjectId },
    emailAccount: { type: Schema.Types.ObjectId, ref: "EmailAccount" },
    to: { type: [String], default: [] },
    cc: { type: [String], default: [] },
    bcc: { type: [String], default: [] },
    subject: { type: String, default: "" },
    html: { type: String, default: "" },
    snippet: String,
  },
  { timestamps: true },
);

mailDraftSchema.index({ owner: 1, updatedAt: -1 });

export type MailDraftDoc = InferSchemaType<typeof mailDraftSchema> & { _id: Types.ObjectId };
const make = () => model("MailDraft", mailDraftSchema, "mailDrafts");
export const MailDraft = (models.MailDraft as ReturnType<typeof make>) || make();
