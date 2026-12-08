import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";
import { BILLABLE_KINDS, INVOICE_STATUSES } from "@/lib/constants";

/** All money is stored in paise (integers) so ₹0.10 charges add up exactly. */

/** One platform-wide document: prices, GST and the details printed on invoices (Super Admin → Billing). */
const billingSettingsSchema = new Schema(
  {
    key: { type: String, default: "default", unique: true },
    prices: {
      lead_search: { type: Number, default: 200 },
      lead_added: { type: Number, default: 10 },
      email_found: { type: Number, default: 10 },
      password_reset: { type: Number, default: 100 },
    },
    gstPercent: { type: Number, default: 18 },
    gstDisplay: { type: String, enum: ["gst", "cgst_sgst", "igst"], default: "gst" },
    /** Bills are due by this day of the month (IST): created on the 1st, paid by the 7th. */
    dueDay: { type: Number, default: 7 },
    /** How long the "Pay now" link in the invoice email works. After that the company pays after signing in. */
    payLinkDays: { type: Number, default: 7 },
    invoicePrefix: { type: String, default: "LLC" },
    invoiceNote: { type: String, default: "" },
    seller: {
      brand: { type: String, default: "Laximo Lead CRM" },
      legalName: { type: String, default: "Laximo Tech Solutions Private Limited" },
      address: { type: String, default: "F1, Amrapali Leisure Park, Greater Noida W Rd, Tech Zone IV, Sector-2, Greater Noida, Uttar Pradesh 201318" },
      state: { type: String, default: "Uttar Pradesh" },
      gstin: { type: String, default: "09AAFCL8601G1ZH" },
      pan: { type: String, default: "AAFCL8601G" },
      sac: { type: String, default: "998314" },
      email: { type: String, default: "info@laximotechsolutions.com" },
      phone: { type: String, default: "8319806408" },
      website: { type: String, default: "https://laximotechsolutions.com" },
    },
  },
  { timestamps: true },
);
export type BillingSettingsDoc = InferSchemaType<typeof billingSettingsSchema> & { _id: Types.ObjectId };
const makeSettings = () => model("BillingSettings", billingSettingsSchema, "billingSettings");
export const BillingSettings = (models.BillingSettings as ReturnType<typeof makeSettings>) || makeSettings();

/** One billable action by someone in a company. `invoice` is set once it has been billed. */
const usageChargeSchema = new Schema(
  {
    company: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User" },
    kind: { type: String, enum: BILLABLE_KINDS, required: true },
    quantity: { type: Number, default: 1 },
    unitPaise: { type: Number, required: true },
    amountPaise: { type: Number, required: true },
    meta: { type: Schema.Types.Mixed },
    invoice: { type: Schema.Types.ObjectId, ref: "Invoice", default: null },
  },
  { timestamps: true },
);
usageChargeSchema.index({ company: 1, invoice: 1, createdAt: 1 });
usageChargeSchema.index({ company: 1, createdAt: -1 });
export type UsageChargeDoc = InferSchemaType<typeof usageChargeSchema> & { _id: Types.ObjectId; createdAt: Date };
const makeCharge = () => model("UsageCharge", usageChargeSchema, "usageCharges");
export const UsageCharge = (models.UsageCharge as ReturnType<typeof makeCharge>) || makeCharge();

/** A monthly bill for one company. Lines and seller/buyer details are frozen when it's created. */
const invoiceSchema = new Schema(
  {
    number: { type: String, required: true, unique: true },
    company: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    lines: [
      {
        _id: false,
        kind: String,
        description: String,
        quantity: Number,
        unitPaise: Number,
        amountPaise: Number,
      },
    ],
    subtotalPaise: { type: Number, required: true },
    gstPercent: { type: Number, default: 0 },
    gstPaise: { type: Number, default: 0 },
    totalPaise: { type: Number, required: true },
    status: { type: String, enum: INVOICE_STATUSES, default: "UNPAID", index: true },
    dueAt: { type: Date, required: true },
    paidAt: Date,
    payment: {
      method: String,
      reference: String,
      razorpayOrderId: String,
      razorpayPaymentId: String,
      note: String,
    },
    seller: { type: Schema.Types.Mixed },
    buyer: { name: String, email: String, address: String, gstin: String, phone: String },
    gstDisplay: String,
    invoiceNote: String,
    emailedAt: Date,
    emailedTo: String,
    /** Payment reminders already emailed ("before_due", "overdue"), so each goes once. */
    reminders: { type: [String], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
invoiceSchema.index({ company: 1, periodStart: 1 });
invoiceSchema.index({ "payment.razorpayOrderId": 1 }, { sparse: true });
export type InvoiceDoc = InferSchemaType<typeof invoiceSchema> & { _id: Types.ObjectId; createdAt: Date };
const makeInvoice = () => model("Invoice", invoiceSchema, "invoices");
export const Invoice = (models.Invoice as ReturnType<typeof makeInvoice>) || makeInvoice();

/** Sequential numbers (e.g. invoice numbers per year). */
const counterSchema = new Schema({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } });
const makeCounter = () => model("Counter", counterSchema, "counters");
export const Counter = (models.Counter as ReturnType<typeof makeCounter>) || makeCounter();
