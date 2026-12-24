import { Types } from "mongoose";
import { isSuperAdmin, type SessionUser } from "../lib/auth";
import { badRequest, conflict, notFound } from "../lib/errors";
import { User, WaNumberAssignment, WhatsappAccount } from "../models";
import { companyOfAccount } from "./conversation.service";
import { notify } from "./notification.service";

/**
 * Employee ↔ WhatsApp number assignments (Company Admin only).
 * Rules: a number can be shared by many employees; an employee has at most one active number; both must be
 * in the same company. The one-number rule is also enforced by a unique index, so concurrent requests can't break it.
 */

const oid = (id: string | Types.ObjectId) => (typeof id === "string" ? new Types.ObjectId(id) : id);
const isDuplicate = (e: unknown) => (e as { code?: number }).code === 11000;

export type AssignmentChange = { previousAccountId: string | null; accountId: string | null };

/** The company number this employee currently sends from, or null. */
export async function activeNumberOf(userId: string | Types.ObjectId) {
  const a = await WaNumberAssignment.findOne({ user: oid(userId), active: true }).select("whatsappAccount").lean();
  return a ? (a.whatsappAccount as Types.ObjectId) : null;
}

/** Employees currently assigned to a number. */
export async function employeesOnNumber(accountId: string | Types.ObjectId) {
  return (await WaNumberAssignment.find({ whatsappAccount: oid(accountId), active: true }).distinct("user")) as Types.ObjectId[];
}

/** Loads a number the admin may manage and returns it with its company. 404s for other companies' numbers. */
async function manageableNumber(admin: SessionUser, accountId: string) {
  if (!Types.ObjectId.isValid(accountId)) throw notFound("Number not found");
  const account = await WhatsappAccount.findById(accountId).select("_id name displayPhone company createdBy active").lean();
  if (!account) throw notFound("Number not found");
  const company = await companyOfAccount(account);
  if (!company || (!isSuperAdmin(admin) && String(company) !== admin.company)) throw notFound("Number not found");
  return { account, company };
}

async function companyEmployee(userId: string, company: Types.ObjectId) {
  if (!Types.ObjectId.isValid(userId)) throw badRequest("Pick an employee");
  const u = await User.findOne({ _id: userId, company, role: "USER", active: true }).select("_id name").lean();
  if (!u) throw badRequest("Pick an active employee from this number's company");
  return u;
}

const label = (a: { name: string; displayPhone?: string | null }) => (a.displayPhone ? `${a.name} (${a.displayPhone})` : a.name);

/**
 * Gives `userId` this number. If they already have another one this is refused, unless `move` is set:
 * then the old assignment ends and the new one starts.
 */
export async function assignNumber(admin: SessionUser, accountId: string, userId: string, opts: { move?: boolean } = {}): Promise<AssignmentChange> {
  const { account, company } = await manageableNumber(admin, accountId);
  const employee = await companyEmployee(userId, company);

  const current = await WaNumberAssignment.findOne({ user: employee._id, active: true }).lean();
  const previousAccountId = current ? String(current.whatsappAccount) : null;
  if (current) {
    const on = await WhatsappAccount.findById(current.whatsappAccount).select("name displayPhone").lean();
    if (previousAccountId === String(account._id)) throw conflict(`${employee.name} is already on this number`);
    if (!opts.move) {
      throw conflict(`${employee.name} already uses ${on ? label(on) : "another number"}. An employee can have only one WhatsApp number: remove it first, or move them.`);
    }
    // Only end the assignment we looked at: if someone else changed it meanwhile, start over.
    const ended = await WaNumberAssignment.updateOne({ _id: current._id, active: true }, { $set: { active: false, removedAt: new Date(), removedBy: oid(admin.id) } });
    if (!ended.modifiedCount) throw conflict("This employee's number was just changed by someone else. Refresh and try again.");
  }

  try {
    await WaNumberAssignment.create({ company, whatsappAccount: account._id, user: employee._id, active: true, assignedAt: new Date(), assignedBy: oid(admin.id) });
  } catch (e) {
    if (isDuplicate(e)) throw conflict(`${employee.name} was just given another number. Refresh and try again.`);
    throw e;
  }

  if (String(employee._id) !== admin.id) {
    await notify([String(employee._id)], {
      type: "NUMBER_ASSIGNED",
      title: "A WhatsApp number was assigned to you",
      body: `${label(account)}. New WhatsApp messages you send go out from this number.`,
      link: "/whatsapp",
    });
  }
  return { previousAccountId, accountId: String(account._id) };
}

/** Takes the number away from the employee. Their existing chats stay theirs (and keep replying from this number). */
export async function removeAssignment(admin: SessionUser, accountId: string, userId: string): Promise<AssignmentChange> {
  const { account } = await manageableNumber(admin, accountId);
  if (!Types.ObjectId.isValid(userId)) throw badRequest("Pick an employee");
  const r = await WaNumberAssignment.updateOne(
    { whatsappAccount: account._id, user: oid(userId), active: true },
    { $set: { active: false, removedAt: new Date(), removedBy: oid(admin.id) } },
  );
  if (!r.modifiedCount) throw notFound("This employee isn't on this number");
  return { previousAccountId: String(account._id), accountId: null };
}

/** Ends every assignment on a number (when the number is removed). */
export async function endAssignmentsForNumber(accountId: string | Types.ObjectId, by: string) {
  await WaNumberAssignment.updateMany({ whatsappAccount: oid(accountId), active: true }, { $set: { active: false, removedAt: new Date(), removedBy: oid(by) } });
}

/** Active assignments per number, with employee names: `{ [accountId]: [{ id, name }] }`. */
export async function assignmentsByNumber(accountIds: (string | Types.ObjectId)[]) {
  const rows = await WaNumberAssignment.find({ whatsappAccount: { $in: accountIds.map(oid) }, active: true })
    .sort({ assignedAt: 1 })
    .populate("user", "name")
    .lean();
  const out = new Map<string, { id: string; name: string }[]>();
  for (const r of rows) {
    const u = r.user as unknown as { _id: Types.ObjectId; name: string } | null;
    if (!u) continue;
    const key = String(r.whatsappAccount);
    out.set(key, [...(out.get(key) ?? []), { id: String(u._id), name: u.name }]);
  }
  return out;
}
