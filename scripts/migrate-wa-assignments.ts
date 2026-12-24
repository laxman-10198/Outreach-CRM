/**
 * One-time move to "many employees per number, one number per employee" (WaNumberAssignment).
 *
 * For every active employee (role USER) without an active assignment:
 *   1. the number they owned before (the number's old `assignedUser`) or added themselves → assign it, if exactly one;
 *   2. otherwise, if the Company Admin picked them for exactly one number (old access "SELECTED") → assign that;
 *   3. otherwise nothing: the Company Admin assigns them under WhatsApp → Employee numbers.
 * Numbers without a `company` get the company of whoever added them.
 * Old fields on numbers are left in place (nothing is deleted), so this is safe to run again.
 *
 *   npm run migrate:wa-assignments            # dry run: prints what it would do
 *   npm run migrate:wa-assignments -- --apply # writes
 */
import mongoose, { Types } from "mongoose";
import { connectDB } from "@/server/lib/db";
import { User, WaNumberAssignment } from "@/server/models";

type RawNumber = {
  _id: Types.ObjectId;
  name: string;
  displayPhone?: string;
  company?: Types.ObjectId | null;
  createdBy?: Types.ObjectId | null;
  assignedUser?: Types.ObjectId | null;
  access?: "ALL" | "SELECTED";
  allowedUsers?: Types.ObjectId[];
};

const apply = process.argv.includes("--apply");
const same = (a: unknown, b: unknown) => a != null && b != null && String(a) === String(b);
const label = (n: RawNumber) => (n.displayPhone ? `${n.name} (${n.displayPhone})` : n.name);

async function main() {
  await connectDB();
  console.log(apply ? "Applying changes." : "Dry run: nothing is written. Add --apply to write.");
  if (apply) await WaNumberAssignment.createIndexes(); // the one-number-per-employee index must exist before inserting

  const raw = mongoose.connection.collection<RawNumber>("whatsappAccounts");
  const numbers = await raw.find({}).toArray();

  // 1. Every number belongs to a company.
  for (const n of numbers.filter((x) => !x.company && x.createdBy)) {
    const owner = await User.findById(n.createdBy).select("company").lean();
    if (!owner?.company) {
      console.log(`! ${label(n)}: added by someone without a company. Left alone.`);
      continue;
    }
    n.company = owner.company as Types.ObjectId;
    console.log(`  ${label(n)}: company set from whoever added it`);
    if (apply) await raw.updateOne({ _id: n._id }, { $set: { company: n.company } });
  }

  // 2. One number per employee.
  const employees = await User.find({ role: "USER", active: true }).select("_id name company").lean();
  let assigned = 0;
  let already = 0;
  const manual: string[] = [];
  for (const u of employees) {
    if (await WaNumberAssignment.exists({ user: u._id, active: true })) {
      already++;
      continue;
    }
    const inCompany = numbers.filter((n) => same(n.company, u.company));
    const owned = inCompany.filter((n) => same(n.assignedUser, u._id) || same(n.createdBy, u._id));
    const picked = inCompany.filter((n) => n.access === "SELECTED" && (n.allowedUsers ?? []).some((id) => same(id, u._id)));
    const choice = owned.length === 1 ? owned[0] : owned.length === 0 && picked.length === 1 ? picked[0] : null;
    if (!choice) {
      const why = owned.length > 1 ? `owned ${owned.length} numbers (${owned.map(label).join(", ")})` : picked.length > 1 ? `was picked for ${picked.length} numbers` : "had no number of their own";
      manual.push(`${u.name}: ${why}`);
      continue;
    }
    console.log(`+ ${u.name} → ${label(choice)}`);
    assigned++;
    if (apply) {
      await WaNumberAssignment.create({ company: choice.company!, whatsappAccount: choice._id, user: u._id, active: true, assignedAt: new Date(), assignedBy: null }).catch((e) => {
        if ((e as { code?: number }).code !== 11000) throw e; // assigned meanwhile: fine
      });
    }
  }

  console.log(`\n${assigned} employee(s) ${apply ? "assigned" : "would be assigned"}; ${already} already had a number.`);
  if (manual.length) {
    console.log(`${manual.length} employee(s) need a number from their Company Admin (WhatsApp → Employee numbers):`);
    for (const m of manual) console.log(`  - ${m}`);
  }
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect();
  process.exit(1);
});
