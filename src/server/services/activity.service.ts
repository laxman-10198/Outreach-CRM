import type { Types } from "mongoose";
import { ACTIVITY_LABEL, type ActivityType, type Channel } from "@/lib/constants";
import { Activity, Lead } from "../models";

type Id = string | Types.ObjectId;

export async function logActivity(input: {
  lead?: Id;
  business?: Id;
  type: ActivityType;
  title?: string;
  description?: string;
  channel?: Channel;
  campaign?: Id;
  message?: Id;
  user?: Id;
  meta?: Record<string, unknown>;
}) {
  // The activity belongs to whoever owns the lead, so it shows up in that user's feeds.
  const lead = input.lead
    ? await Lead.findOneAndUpdate({ _id: input.lead }, { $set: { lastActivityAt: new Date() } }).select("owner").lean()
    : null;
  return Activity.create({ ...input, owner: lead?.owner ?? undefined, title: input.title ?? ACTIVITY_LABEL[input.type] });
}
