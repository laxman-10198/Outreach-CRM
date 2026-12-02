import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { CREDENTIAL_PROVIDERS } from "@/lib/constants";

/**
 * API keys set from the "Keys & Credentials" page.
 * PLATFORM keys are set by the Super Admin and apply to everyone; USER keys are a user's own and are
 * only used when no platform key exists.
 */
const credentialSchema = new Schema(
  {
    provider: { type: String, enum: CREDENTIAL_PROVIDERS, required: true },
    scope: { type: String, enum: ["PLATFORM", "USER"], required: true },
    owner: { type: Schema.Types.ObjectId, ref: "User", default: null },
    /** AES-256-GCM encrypted JSON of the field values. Never returned by the API. */
    values: { type: String, required: true, select: false },
    /** Masked preview per field, e.g. { apiKey: "AIza••••x9Kq" }. */
    hints: { type: Map, of: String, default: {} },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

credentialSchema.index({ provider: 1, scope: 1, owner: 1 }, { unique: true });

export type CredentialDoc = InferSchemaType<typeof credentialSchema> & { _id: Types.ObjectId };
const make = () => model("Credential", credentialSchema, "credentials");
export const Credential = (models.Credential as ReturnType<typeof make>) || make();
