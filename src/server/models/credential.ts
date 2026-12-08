import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { CREDENTIAL_PROVIDERS, CREDENTIAL_SCOPES } from "@/lib/constants";

/**
 * API keys set from the "Keys & Credentials" page.
 * - PLATFORM: set by the Super Admin; used by the platform itself and by companies allowed to use platform keys.
 * - COMPANY: set by a Company Admin for their company (`owner` is the company id).
 * - USER: a user's own key (`owner` is the user id).
 */
const credentialSchema = new Schema(
  {
    provider: { type: String, enum: CREDENTIAL_PROVIDERS, required: true },
    scope: { type: String, enum: CREDENTIAL_SCOPES, required: true },
    /** Company id for COMPANY keys, user id for USER keys, null for PLATFORM. */
    owner: { type: Schema.Types.ObjectId, default: null },
    /** AES-256-GCM encrypted JSON of the field values. Never returned by the API. */
    values: { type: String, required: true, select: false },
    /** Masked preview per field, e.g. { apiKey: "AIzaXXXXXXXXx9Kq" }. */
    hints: { type: Map, of: String, default: {} },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

credentialSchema.index({ provider: 1, scope: 1, owner: 1 }, { unique: true });

export type CredentialDoc = InferSchemaType<typeof credentialSchema> & { _id: Types.ObjectId };
const make = () => model("Credential", credentialSchema, "credentials");
export const Credential = (models.Credential as ReturnType<typeof make>) || make();
