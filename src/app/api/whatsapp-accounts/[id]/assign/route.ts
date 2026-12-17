import { Types } from "mongoose";
import { waAssignNumberSchema } from "@/lib/schemas";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { isSuperAdmin } from "@/server/lib/auth";
import { badRequest, notFound } from "@/server/lib/errors";
import { User, WhatsappAccount, WaConversation } from "@/server/models";
import { companyOfAccount } from "@/server/services/conversation.service";
import { notify } from "@/server/services/notification.service";

/**
 * Assigns a company number to one employee (or clears it). The employee gets access to the number, new chats
 * from unknown customers on it go to them, and its unassigned chats become theirs.
 */
export const PUT = authed<{ id: string }>({ role: "COMPANY_ADMIN" }, async ({ req, user, params }) => {
  const b = await parseBody(req, waAssignNumberSchema);
  if (!Types.ObjectId.isValid(params.id)) throw notFound("Number not found");
  const account = await WhatsappAccount.findById(params.id).select("_id name displayPhone company createdBy access assignedUser").lean();
  if (!account) throw notFound("Number not found");
  const company = await companyOfAccount(account);
  if (!isSuperAdmin(user) && String(company ?? "") !== user.company) throw notFound("Number not found");

  if (b.userId) {
    const target = await User.findOne({ _id: b.userId, company, active: true }).select("_id name").lean();
    if (!target) throw badRequest("Pick an active employee from this company");
    await WhatsappAccount.updateOne(
      { _id: account._id },
      { $set: { assignedUser: target._id }, ...(account.access === "SELECTED" ? { $addToSet: { allowedUsers: target._id } } : {}) },
    );
    await WaConversation.updateMany({ whatsappAccount: account._id, assignedUser: null, lead: null }, { $set: { assignedUser: target._id } });
    if (String(target._id) !== user.id) {
      await notify([String(target._id)], {
        type: "NUMBER_ASSIGNED",
        title: "A WhatsApp number was assigned to you",
        body: account.displayPhone ? `${account.name} (${account.displayPhone})` : account.name,
        link: "/whatsapp-inbox",
      });
    }
  } else {
    await WhatsappAccount.updateOne({ _id: account._id }, { $set: { assignedUser: null } });
  }
  await audit(req, user.id, "whatsapp_account.assign", "whatsappAccount", params.id, { userId: b.userId, previous: account.assignedUser ? String(account.assignedUser) : null });
  return { ok: true };
});
