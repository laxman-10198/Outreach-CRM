import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { CREDENTIAL_MODES, FEATURES, ROLES } from "@/lib/constants";

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: "USER", required: true },
    /** The company a Company Admin or User belongs to. Empty only for the Super Admin. */
    company: { type: Schema.Types.ObjectId, ref: "Company", default: null },
    /** Features this user may use. Ignored for Super Admins and Company Admins (they have everything). */
    features: { type: [{ type: String, enum: FEATURES }], default: [] },
    /** SHARED: use the company's keys & sender accounts. OWN: must set up their own in Keys & Credentials. */
    credentialMode: { type: String, enum: CREDENTIAL_MODES, default: "SHARED" },
    /** false = blocked: can't sign in, existing sessions are rejected. */
    active: { type: Boolean, default: true },
    blockedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    /** Bump to invalidate every existing session for this user. */
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: Date,
  },
  { timestamps: true },
);

// Exactly one Super Admin for the platform, and at most one Company Admin per company — enforced by the database.
userSchema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: "SUPER_ADMIN" }, name: "one_super_admin" });
userSchema.index({ company: 1 }, { unique: true, partialFilterExpression: { role: "COMPANY_ADMIN" }, name: "one_admin_per_company" });
userSchema.index({ company: 1, createdAt: 1 });

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
const make = () => model("User", userSchema, "users");
export const User = (models.User as ReturnType<typeof make>) || make();
