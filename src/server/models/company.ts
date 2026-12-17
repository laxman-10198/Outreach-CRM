import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

/**
 * A customer company. Created by the Super Admin; run by its one Company Admin, who adds the company's users,
 * sets their features and configures the company's own API keys and sender accounts.
 */
const companySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    /** false = blocked: no one in the company can sign in, and their campaigns are paused. */
    active: { type: Boolean, default: true },
    blockedAt: Date,
    /** Printed on the company's invoices ("Billed to"). Invoices are emailed to billingEmail, else the Company Admin. */
    billing: {
      legalName: String,
      address: String,
      gstin: String,
      email: String,
      phone: String,
    },
    /** Round-robin lead assignment: the employee who got the last lead, so the next batch continues the rotation. */
    roundRobinLastUser: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
companySchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

export type CompanyDoc = InferSchemaType<typeof companySchema> & { _id: Types.ObjectId };
const make = () => model("Company", companySchema, "companies");
export const Company = (models.Company as ReturnType<typeof make>) || make();
