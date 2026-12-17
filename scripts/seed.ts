/**
 * Creates the Super Admin and a starter email template, and migrates older data to the
 * Super Admin → Company Admin → User model (safe to run repeatedly).
 * Usage: npm run seed  (reads SEED_ADMIN_* and optional SEED_DEFAULT_COMPANY from .env / .env.local)
 */
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "@/server/lib/db";
import { SALES_TEMPLATES } from "@/lib/sales-templates";
import { FEATURES, type Feature } from "@/lib/constants";
import { Activity, Business, Campaign, CampaignMessage, Company, Counter, FollowUp, Lead, Template, User, WhatsappAccount } from "@/server/models";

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

/**
 * There is only one Super Admin. If older data has several, keep `preferEmail` (else the oldest) and
 * demote the rest to blocked Users, so nothing is deleted without a person deciding to.
 */
async function ensureSingleSuperAdmin(preferEmail?: string) {
  const all = await User.find({ role: "SUPER_ADMIN" }).sort({ createdAt: 1 });
  if (all.length <= 1) return all[0] ?? null;
  const keep = all.find((u) => u.email === preferEmail) ?? all[0];
  for (const extra of all.filter((u) => u.id !== keep.id)) {
    await User.collection.updateOne(
      { _id: extra._id },
      { $set: { role: "USER", features: [], active: false, blockedAt: new Date() }, $inc: { tokenVersion: 1 } },
    );
    console.log(`! ${extra.email} was also a Super Admin — demoted to a blocked User (only ${keep.email} stays Super Admin)`);
  }
  return keep;
}

/** Users from before companies existed join one default company (no Company Admin until the Super Admin picks one). */
async function assignDefaultCompany(name: string, createdBy: mongoose.Types.ObjectId) {
  const homeless = { role: { $ne: "SUPER_ADMIN" as const }, $or: [{ company: null }, { company: { $exists: false } }] };
  if (!(await User.collection.findOne(homeless, { projection: { _id: 1 } }))) return;
  let company = await Company.findOne({ name }).collation({ locale: "en", strength: 2 });
  if (!company) {
    company = await Company.create({ name, createdBy });
    console.log(`✓ Created company "${name}"`);
  }
  const r = await User.collection.updateMany(homeless, { $set: { company: company._id } });
  console.log(`✓ Moved ${r.modifiedCount} user(s) into "${company.name}"`);
}

/** Templates made by the Super Admin become platform templates; others belong to their creator's company. */
async function backfillTemplateCompanies() {
  const loose = await Template.collection.find({ company: { $exists: false } }).project({ createdBy: 1 }).toArray();
  if (!loose.length) return;
  const creators = await User.find({ _id: { $in: loose.map((t) => t.createdBy).filter(Boolean) } }).select("role company").lean();
  const companyOf = new Map(creators.map((u) => [String(u._id), u.role === "SUPER_ADMIN" ? null : (u.company ?? null)]));
  for (const t of loose) {
    await Template.collection.updateOne({ _id: t._id }, { $set: { company: companyOf.get(String(t.createdBy)) ?? null } });
  }
  console.log(`✓ Assigned ${loose.length} template(s) to their company (or the platform)`);
}

/** Leads show their business's Google photo; copy it onto leads created before the field existed. */
async function backfillLeadPhotos() {
  const businesses = await Business.find({ photoName: { $nin: [null, ""] } }).select("photoName").lean();
  let n = 0;
  for (const b of businesses) {
    const r = await Lead.updateMany({ business: b._id, photoName: { $ne: b.photoName } }, { $set: { photoName: b.photoName } });
    n += r.modifiedCount;
  }
  if (n) console.log(`✓ Added the business photo to ${n} lead(s)`);
}

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME ?? "Super Admin";
  if (!email || !password) throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD");
  if (password.length < 10) throw new Error("SEED_ADMIN_PASSWORD must be at least 10 characters");

  await connectDB();
  await migrateRoles();
  await ensureSingleSuperAdmin(process.env.SEED_SUPER_ADMIN_EMAIL?.toLowerCase());

  let admin = await User.findOne({ email });
  // Deploys run this every time: only bootstrap an admin when there is no Super Admin at all,
  // so an admin account someone deliberately deleted isn't re-created.
  const existingSuperAdmin = admin ? null : await User.findOne({ role: "SUPER_ADMIN" }).sort({ createdAt: 1 });
  if (admin) {
    console.log(`✓ User ${email} already exists (role ${admin.role}) — left unchanged`);
  } else if (existingSuperAdmin) {
    admin = existingSuperAdmin;
    console.log(`✓ Super Admin ${existingSuperAdmin.email} already exists — not creating ${email}`);
  } else {
    admin = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12), role: "SUPER_ADMIN" });
    console.log(`✓ Created Super Admin ${email}`);
  }
  const superAdmin = admin.role === "SUPER_ADMIN" ? admin : await User.findOne({ role: "SUPER_ADMIN" }).sort({ createdAt: 1 });
  await backfillOwners((superAdmin ?? admin)._id);
  await assignDefaultCompany(process.env.SEED_DEFAULT_COMPANY?.trim() || "Laximo Tech Solutions", (superAdmin ?? admin)._id);
  await backfillTemplateCompanies();
  await backfillLeadPhotos();
  await backfillWhatsappCompanies();

  // Unique indexes (and dropping the old one-lead-per-business index) once data is in shape.
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  console.log("✓ Indexes in sync");

  await Template.updateOne(
    { company: null, channel: "EMAIL", name: "Restaurant Introduction" },
    {
      $setOnInsert: {
        company: null,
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

  // Ready-made sales emails (one per category + a follow-up sequence), shared with every company. Added once:
  // templates the Super Admin later edits or deletes are left alone on the next deploy.
  if (!(await Counter.exists({ _id: "seed:sales-templates:v1" }))) {
    let added = 0;
    for (const t of SALES_TEMPLATES) {
      const r = await Template.updateOne({ company: null, channel: "EMAIL", name: t.name }, { $setOnInsert: { company: null, channel: "EMAIL", ...t } }, { upsert: true });
      added += r.upsertedCount;
    }
    await Counter.create({ _id: "seed:sales-templates:v1", seq: 1 });
    console.log(`✓ Sales template library added (${added} new)`);
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

/** WhatsApp numbers added before chats existed: record the company they belong to (from whoever added them). */
async function backfillWhatsappCompanies() {
  const numbers = await WhatsappAccount.find({ $or: [{ company: null }, { company: { $exists: false } }] }).select("_id createdBy").lean();
  let n = 0;
  for (const a of numbers) {
    const owner = a.createdBy ? await User.findById(a.createdBy).select("company").lean() : null;
    if (owner?.company) {
      await WhatsappAccount.updateOne({ _id: a._id }, { $set: { company: owner.company } });
      n++;
    }
  }
  if (n) console.log(`✓ Linked ${n} WhatsApp number(s) to their company`);
}
