import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

/**
 * An email read from the inbox of one of the company's mailboxes.
 * - A reply from a lead (it answers mail we sent): `lead` and `owner` are set, and the lead's owner sees it.
 * - Any other mail (mailboxes set to bring in all mail): no lead or owner; everyone who can use the mailbox sees it.
 */
const inboxMessageSchema = new Schema(
  {
    emailAccount: { type: Schema.Types.ObjectId, ref: "EmailAccount", required: true },
    lead: { type: Schema.Types.ObjectId, ref: "Lead", index: true },
    contact: { type: Schema.Types.ObjectId, ref: "Contact" },
    /** The outbound message this answers (best match), for the campaign's reply count. */
    inReplyToMessage: { type: Schema.Types.ObjectId, ref: "CampaignMessage" },
    /** The lead's owner: who sees it (and their Company Admin). Unset for mail that isn't from a lead. */
    owner: { type: Schema.Types.ObjectId, ref: "User" },
    fromEmail: { type: String, required: true, lowercase: true },
    fromName: String,
    to: String,
    /** Everyone the mail was addressed to (To) and copied (Cc), for "Reply all". */
    toList: { type: [String], default: undefined },
    cc: { type: [String], default: undefined },
    subject: String,
    text: String,
    /** Shown only in a sandboxed iframe (no scripts). */
    html: String,
    snippet: String,
    attachments: { type: [{ name: String, size: Number, contentType: String }], default: [] },
    /** RFC 5322 Message-ID, used to thread the reply and to skip duplicates. */
    messageId: { type: String, required: true },
    references: String,
    /** Where it lives in the mailbox: the IMAP UID (and folder) or the Gmail message id. */
    imapUid: Number,
    imapFolder: String,
    gmailId: String,
    gmailThreadId: String,
    receivedAt: { type: Date, required: true },
    readAt: Date,
    readBy: { type: Schema.Types.ObjectId, ref: "User" },
    starredAt: Date,
    deletedAt: Date,
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    /** "Delete forever" from the Trash: hidden everywhere, kept only so the mailbox sync never brings it back. */
    purgedAt: Date,
  },
  { timestamps: true },
);

inboxMessageSchema.index({ emailAccount: 1, messageId: 1 }, { unique: true });
inboxMessageSchema.index({ owner: 1, deletedAt: 1, receivedAt: -1 });
inboxMessageSchema.index({ emailAccount: 1, deletedAt: 1, receivedAt: -1 });

export type InboxMessageDoc = InferSchemaType<typeof inboxMessageSchema> & { _id: Types.ObjectId };
const make = () => model("InboxMessage", inboxMessageSchema, "inboxMessages");
export const InboxMessage = (models.InboxMessage as ReturnType<typeof make>) || make();
