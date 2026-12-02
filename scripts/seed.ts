/**
 * Creates the first Super Admin and a starter email template, and migrates
 * older data to the multi-user model (safe to run repeatedly).
 * Usage: npm run seed  (reads SEED_ADMIN_* from .env / .env.local)
 */
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "@/server/lib/db";
import { FEATURES, type Feature } from "@/lib/constants";
import { Activity, Campaign, CampaignMessage, FollowUp, Lead, Template, User } from "@/server/models";

/** Old 5-role model → Super Admin + Users with features matching what they could do before. */
const LEGACY_FEATURES: Record<string, Feature[]> = {
  ADMIN: [...FEATURES],
  MANAGER: [...FEATURES],
  AGENT: ["lead_search", "leads", "email", "whatsapp", "follow_ups", "activity", "analytics"],
  VIEWER: ["activity", "analytics"],
};

async function migrateRoles() {
  const users = User.collection;
  for (const [role, features] of Object.entries(LEGACY_FEATURES)) {
    const r = await users.updateMany({ role }, { $set: { role: "USER", features } });
    if (r.modifiedCount) console.log(`✓ Migrated ${r.modifiedCount} ${role} user(s) → User`);
  }
  await users.updateMany({ features: { $exists: false } }, { $set: { features: [] } });
}

/** Every lead gets an owner; activities, follow-ups and messages inherit their lead's owner. */
async function backfillOwners(fallbackOwner: mongoose.Types.ObjectId) {
  const leads = await Lead.collection.updateMany({ owner: null, createdBy: { $ne: null } }, [{ $set: { owner: "$createdBy" } }]);
  const orphans = await Lead.collection.updateMany({ owner: null }, { $set: { owner: fallbackOwner } });
  if (leads.modifiedCount + orphans.modifiedCount) console.log(`✓ Assigned owners to ${leads.modifiedCount + orphans.modifiedCount} lead(s)`);

  for (const model of [Activity, FollowUp, CampaignMessage]) {
    const coll = model.collection.collectionName;
    await model.aggregate([
      { $match: { owner: null, lead: { $ne: null } } },
      { $lookup: { from: Lead.collection.collectionName, localField: "lead", foreignField: "_id", as: "l", pipeline: [{ $project: { owner: 1 } }] } },
      { $unwind: "$l" },
      { $project: { owner: "$l.owner" } },
      { $merge: { into: coll, on: "_id", whenMatched: "merge", whenNotMatched: "discard" } },
    ]);
  }
  await Campaign.collection.updateMany({ createdBy: null }, { $set: { createdBy: fallbackOwner } });
}

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME ?? "Super Admin";
  if (!email || !password) throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD");
  if (password.length < 10) throw new Error("SEED_ADMIN_PASSWORD must be at least 10 characters");

  await connectDB();
  await migrateRoles();

  let admin = await User.findOne({ email });
  if (admin) {
    console.log(`✓ User ${email} already exists (role ${admin.role}) — left unchanged`);
  } else {
    admin = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12), role: "SUPER_ADMIN" });
    console.log(`✓ Created Super Admin ${email}`);
  }
  const superAdmin = admin.role === "SUPER_ADMIN" ? admin : await User.findOne({ role: "SUPER_ADMIN" }).sort({ createdAt: 1 });
  await backfillOwners((superAdmin ?? admin)._id);

  // Unique indexes (and dropping the old one-lead-per-business index) once data is in shape.
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  console.log("✓ Indexes in sync");

  await Template.updateOne(
    { channel: "EMAIL", name: "Restaurant Introduction" },
    {
      $setOnInsert: {
        channel: "EMAIL",
        name: "Restaurant Introduction",
        category: "Introduction",
        subject: "Helping {{business_name}} get more online orders",
        html: `<p>Hi {{contact_name}},</p>
<p>I came across <strong>{{business_name}}</strong> in {{city}} and loved what I saw. We help restaurants like yours grow with a fast website, online ordering and local marketing.</p>
<p>Would you be open to a 15-minute call this week?</p>
<p>Best regards,<br/>{{sender_name}}<br/>{{sender_email}}</p>
<p style="font-size:12px;color:#6b7280">If you'd rather not hear from us, <a href="{{unsubscribe_url}}">unsubscribe here</a>.</p>`,
      },
    },
    { upsert: true },
  );
  console.log("✓ Starter email template ready");
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
