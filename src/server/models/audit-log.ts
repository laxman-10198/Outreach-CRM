import { Schema, model, models, type InferSchemaType, type Types } from "mongoose";

const auditLogSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User" },
    action: { type: String, required: true },
    resource: String,
    resourceId: String,
    ip: String,
    userAgent: String,
    meta: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ user: 1, createdAt: -1 });

export type AuditLogDoc = InferSchemaType<typeof auditLogSchema> & { _id: Types.ObjectId };
const make = () => model("AuditLog", auditLogSchema, "auditLogs");
export const AuditLog = (models.AuditLog as ReturnType<typeof make>) || make();
