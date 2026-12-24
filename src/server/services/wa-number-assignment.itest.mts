/**
 * Acceptance tests: several employees share a WhatsApp number, each employee has one number, and chats stay with the
 * lead's employee. Real MongoDB and Redis; only the calls to Meta's Graph API are stubbed.
 *
 *   npm run test:integration (needs MongoDB + Redis)
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// Own throwaway database, so this can run next to the other integration tests.
const base = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/laximo_crm";
process.env.MONGODB_URI = base.replace(/\/([^/?]+)(\?|$)/, (_, db: string, q: string) => `/${db}_test_assign${q}`);

const sent: { url: string; body: unknown }[] = [];
let seq = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith("https://graph.facebook.com/")) return realFetch(input, init);
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
  sent.push({ url, body });
  if (body?.status === "read") return Response.json({ success: true });
  return Response.json({ messages: [{ id: `wamid.out.${++seq}` }] });
}) as typeof fetch;

const { default: mongoose } = await import("mongoose");
const { connectDB } = await import("../lib/db");
const { encrypt } = await import("../lib/crypto");
const { assertCanUseWhatsappNumber, whatsappAccountFilter } = await import("../lib/accounts");
const M = await import("../models");
const C = await import("./conversation.service");
const W = await import("./wa-assignment.service");
const { assignLeads } = await import("./assignment.service");
type SessionUser = import("../lib/auth").SessionUser;

const ids = {} as Record<string, string>;
const users = {} as Record<"admin" | "empA" | "empB" | "empC" | "adminB" | "empX", SessionUser>;
const msg = (from: string, id: string, text: string) => ({ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } });
const account = (id: string) => M.WhatsappAccount.findById(id).lean().then((a) => a!);
const notified = (user: string, conv: string) => M.Notification.exists({ user, key: `wa:${conv}` }).then(Boolean);

before(async () => {
  await connectDB();
  await mongoose.connection.db!.dropDatabase();
  await Promise.all(Object.values(M).filter((m) => typeof m === "function" && "syncIndexes" in m).map((m) => (m as { syncIndexes: () => Promise<unknown> }).syncIndexes()));

  const [coA, coB] = await M.Company.create([{ name: "Company A" }, { name: "Company B" }]);
  const mk = (name: string, role: "COMPANY_ADMIN" | "USER", c: typeof coA) =>
    M.User.create({ name, email: `${name}@test.local`, passwordHash: "x", role, company: c._id, features: ["whatsapp", "leads"] as ("whatsapp" | "leads")[] });
  const admin = await mk("admin", "COMPANY_ADMIN", coA);
  const [empA, empB, empC] = await Promise.all([mk("empA", "USER", coA), mk("empB", "USER", coA), mk("empC", "USER", coA)]);
  const adminB = await mk("adminB", "COMPANY_ADMIN", coB);
  const empX = await mk("empX", "USER", coB);
  Object.assign(ids, {
    coA: String(coA._id), coB: String(coB._id),
    admin: String(admin._id), empA: String(empA._id), empB: String(empB._id), empC: String(empC._id), adminB: String(adminB._id), empX: String(empX._id),
  });

  const membersA = [ids.admin, ids.empA, ids.empB, ids.empC];
  const membersB = [ids.adminB, ids.empX];
  const session = (id: string, role: SessionUser["role"], company: string, members: string[], adminId: string): SessionUser => ({
    id, name: id, email: `${id}@test.local`, role, features: ["whatsapp", "leads"], credentialMode: "SHARED",
    company, companyName: "Co", companyAdminId: adminId, memberIds: members,
  });
  users.admin = session(ids.admin, "COMPANY_ADMIN", ids.coA, membersA, ids.admin);
  users.empA = session(ids.empA, "USER", ids.coA, membersA, ids.admin);
  users.empB = session(ids.empB, "USER", ids.coA, membersA, ids.admin);
  users.empC = session(ids.empC, "USER", ids.coA, membersA, ids.admin);
  users.adminB = session(ids.adminB, "COMPANY_ADMIN", ids.coB, membersB, ids.adminB);
  users.empX = session(ids.empX, "USER", ids.coB, membersB, ids.adminB);

  const token = encrypt("test-token");
  const [n1, n2, n3] = await M.WhatsappAccount.create([
    { name: "Number 1", phoneNumberId: "PN_1", wabaId: "WABA_A", accessToken: token, createdBy: admin._id, company: coA._id },
    { name: "Number 2", phoneNumberId: "PN_2", wabaId: "WABA_A", accessToken: token, createdBy: admin._id, company: coA._id },
    { name: "Number 3", phoneNumberId: "PN_3", wabaId: "WABA_B", accessToken: token, createdBy: adminB._id, company: coB._id },
  ]);
  Object.assign(ids, { n1: String(n1._id), n2: String(n2._id), n3: String(n3._id) });

  const lead = async (name: string, phone: string, owner: typeof empA) => {
    const biz = await M.Business.create({ name, normalizedPhone: phone });
    const l = await M.Lead.create({ business: biz._id, name, phone, owner: owner._id, createdBy: owner._id });
    await M.Contact.create({ lead: l._id, business: biz._id, phone, normalizedPhone: phone, isPrimary: true });
    return String(l._id);
  };
  ids.lead101 = await lead("Lead 101", "+15550000101", empA);
  ids.lead202 = await lead("Lead 202", "+15550000202", empB);
});

after(async () => {
  await mongoose.connection.db?.dropDatabase();
  await mongoose.disconnect();
  const { redis } = await import("../lib/redis");
  redis().disconnect();
  const g = globalThis as unknown as { __rtSub?: { disconnect: () => void } };
  g.__rtSub?.disconnect();
});

describe("WhatsApp number assignments", () => {
  it("1. assigns Number 1 to Employee A", async () => {
    const r = await W.assignNumber(users.admin, ids.n1, ids.empA);
    assert.deepEqual(r, { previousAccountId: null, accountId: ids.n1 });
    assert.equal(String(await W.activeNumberOf(ids.empA)), ids.n1);
    assert.ok(await M.Notification.exists({ user: ids.empA, type: "NUMBER_ASSIGNED" }));
  });

  it("2. assigns the same Number 1 to Employee B too", async () => {
    await W.assignNumber(users.admin, ids.n1, ids.empB);
    const on = (await W.assignmentsByNumber([ids.n1])).get(ids.n1)!.map((e) => e.name).sort();
    assert.deepEqual(on, ["empA", "empB"]);
  });

  it("3. refuses Number 2 for Employee A while Number 1 is active", async () => {
    await assert.rejects(W.assignNumber(users.admin, ids.n2, ids.empA), /only one WhatsApp number/);
    await assert.rejects(W.assignNumber(users.admin, ids.n1, ids.empA), /already on this number/);
    assert.equal(String(await W.activeNumberOf(ids.empA)), ids.n1);
  });

  it("4. assigns Number 2 to Employee A after removing Number 1, and keeps the history", async () => {
    await W.removeAssignment(users.admin, ids.n1, ids.empA);
    assert.equal(await W.activeNumberOf(ids.empA), null);
    await W.assignNumber(users.admin, ids.n2, ids.empA);
    assert.equal(String(await W.activeNumberOf(ids.empA)), ids.n2);
    // Move back to Number 1 in one step (for the chat tests below).
    const r = await W.assignNumber(users.admin, ids.n1, ids.empA, { move: true });
    assert.deepEqual(r, { previousAccountId: ids.n2, accountId: ids.n1 });
    assert.equal(await M.WaNumberAssignment.countDocuments({ user: ids.empA }), 3);
    assert.equal(await M.WaNumberAssignment.countDocuments({ user: ids.empA, active: true }), 1);
  });

  it("never gives one employee two numbers, even when two admins assign at the same moment", async () => {
    const results = await Promise.allSettled([W.assignNumber(users.admin, ids.n1, ids.empC), W.assignNumber(users.admin, ids.n2, ids.empC)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(await M.WaNumberAssignment.countDocuments({ user: ids.empC, active: true }), 1);
    // And the database itself refuses a second active row.
    await assert.rejects(M.WaNumberAssignment.create({ company: ids.coA, whatsappAccount: ids.n2, user: ids.empC }), /E11000/);
    await M.WaNumberAssignment.updateMany({ user: ids.empC }, { $set: { active: false } });
  });

  it("11. keeps numbers inside their company", async () => {
    await assert.rejects(W.assignNumber(users.admin, ids.n1, ids.empX), /from this number's company/, "Company A admin can't put Company B's employee on Number 1");
    await assert.rejects(W.assignNumber(users.adminB, ids.n1, ids.empX), /not found/i, "Company B admin can't see Number 1");
    await W.assignNumber(users.adminB, ids.n3, ids.empX);
    await assert.rejects(assertCanUseWhatsappNumber(users.empX, ids.n1), /only send from the WhatsApp number assigned to you/);
    assert.equal(await M.WhatsappAccount.countDocuments(await whatsappAccountFilter(users.adminB)), 1, "Company B admin lists only Number 3");
  });

  it("lets an employee send only from their own number", async () => {
    await assert.doesNotReject(assertCanUseWhatsappNumber(users.empA, ids.n1));
    await assert.rejects(assertCanUseWhatsappNumber(users.empA, ids.n2), /only send from the WhatsApp number assigned to you/);
    await assert.rejects(assertCanUseWhatsappNumber(users.empC, ids.n1), /No WhatsApp number is assigned to you/);
    await assert.doesNotReject(assertCanUseWhatsappNumber(users.admin, ids.n2), "a Company Admin may use any company number");
    const listA = await M.WhatsappAccount.find(await whatsappAccountFilter(users.empA)).lean();
    assert.deepEqual(listA.map((a) => String(a._id)), [ids.n1]);
  });
});

describe("Chats on a shared number", () => {
  it("5. Employee A messages Lead 101 from Number 1", async () => {
    await C.mirrorSentCampaignMessage({ accountId: ids.n1, to: "+15550000101", leadId: ids.lead101, providerMessageId: "wamid.a.1", campaignMessageId: new mongoose.Types.ObjectId(), sentBy: ids.empA, type: "text", text: "Hello from A" });
    const conv = await M.WaConversation.findOne({ whatsappAccount: ids.n1, waId: "+15550000101" }).lean();
    assert.equal(String(conv!.assignedUser), ids.empA);
    assert.equal(String(conv!.lead), ids.lead101);
    ids.conv101 = String(conv!._id);
  });

  it("6. Lead 101's reply reaches only Employee A", async () => {
    await M.Notification.deleteMany({});
    assert.equal(await C.recordInbound(await account(ids.n1), msg("15550000101", "wamid.in.101", "Hi A")), true);
    assert.equal(await notified(ids.empA, ids.conv101), true);
    assert.equal(await notified(ids.empB, ids.conv101), false);
  });

  it("7. Employee B messages Lead 202 from the same Number 1", async () => {
    await C.mirrorSentCampaignMessage({ accountId: ids.n1, to: "+15550000202", leadId: ids.lead202, providerMessageId: "wamid.b.1", campaignMessageId: new mongoose.Types.ObjectId(), sentBy: ids.empB, type: "text", text: "Hello from B" });
    const conv = await M.WaConversation.findOne({ whatsappAccount: ids.n1, waId: "+15550000202" }).lean();
    assert.equal(String(conv!.assignedUser), ids.empB);
    ids.conv202 = String(conv!._id);
  });

  it("8. Lead 202's reply reaches only Employee B", async () => {
    await M.Notification.deleteMany({});
    await C.recordInbound(await account(ids.n1), msg("15550000202", "wamid.in.202", "Hi B"));
    assert.equal(await notified(ids.empB, ids.conv202), true);
    assert.equal(await notified(ids.empA, ids.conv202), false);
  });

  it("9. Employee A can't open, list or reply to Employee B's chat", async () => {
    await assert.rejects(C.visibleConversation(users.empA, ids.conv202), /not found/i);
    await assert.rejects(C.sendFromConversation(users.empA, ids.conv202, { type: "text", text: "hi" }), /not found/i);
    await assert.rejects(C.assignConversation(users.empA, ids.conv202, ids.empA), /Only an admin/);
    const listA = await C.listConversations(users.empA, { view: "all", page: 1, pageSize: 30 });
    assert.deepEqual(listA.items.map((c) => c.id), [ids.conv101]);
    const listAdmin = await C.listConversations(users.admin, { view: "all", page: 1, pageSize: 30 });
    assert.equal(listAdmin.total, 2);
    await assert.rejects(C.visibleConversation(users.empX, ids.conv101), /not found/i, "other company");
  });

  it("sends an unknown customer to the Company Admin's unassigned inbox", async () => {
    await M.Notification.deleteMany({});
    await C.recordInbound(await account(ids.n1), msg("15550009999", "wamid.in.unknown", "Who is this?"));
    const conv = await M.WaConversation.findOne({ whatsappAccount: ids.n1, waId: "+15550009999" }).lean();
    assert.equal(conv!.assignedUser, null);
    assert.equal(await notified(ids.admin, String(conv!._id)), true);
    assert.equal(await notified(ids.empA, String(conv!._id)), false);
    assert.equal(await notified(ids.empB, String(conv!._id)), false);
    await assert.rejects(C.visibleConversation(users.empA, String(conv!._id)), /not found/i);
    const unassigned = await C.listConversations(users.admin, { view: "unassigned", page: 1, pageSize: 30 });
    assert.deepEqual(unassigned.items.map((c) => c.id), [String(conv!._id)]);
  });

  it("lets Employee A keep replying on Number 1 after being moved to Number 2", async () => {
    await W.assignNumber(users.admin, ids.n2, ids.empA, { move: true });
    sent.length = 0;
    await C.sendFromConversation(users.empA, ids.conv101, { type: "text", text: "Still here" });
    assert.match(sent[0].url, /\/PN_1\/messages$/, "the chat keeps its own number");
    await W.assignNumber(users.admin, ids.n1, ids.empA, { move: true });
  });

  it("10. after Lead 101 moves from A to B, its replies go to B", async () => {
    await assignLeads(null, users.admin, { ids: [ids.lead101], userIds: [ids.empB], mode: "single" });
    assert.equal(String((await M.WaConversation.findById(ids.conv101).lean())!.assignedUser), ids.empB);
    await M.Notification.deleteMany({});
    await C.recordInbound(await account(ids.n1), msg("15550000101", "wamid.in.101b", "Anyone there?"));
    assert.equal(await notified(ids.empB, ids.conv101), true);
    assert.equal(await notified(ids.empA, ids.conv101), false);
    await assert.rejects(C.visibleConversation(users.empA, ids.conv101), /not found/i);
    assert.equal(await M.WaMessage.countDocuments({ conversation: ids.conv101 }), 4, "history kept: 2 sent, 2 received");
  });

  it("12. ignores a duplicate webhook", async () => {
    const before = await M.WaMessage.countDocuments({ conversation: ids.conv202 });
    assert.equal(await C.recordInbound(await account(ids.n1), msg("15550000202", "wamid.in.202", "Hi B")), false);
    assert.equal(await M.WaMessage.countDocuments({ conversation: ids.conv202 }), before);
    assert.equal(await M.WaConversation.countDocuments({ whatsappAccount: ids.n1, waId: "+15550000202" }), 1);
  });

  it("ends a number's assignments when the number is removed", async () => {
    await W.endAssignmentsForNumber(ids.n3, ids.adminB);
    assert.equal(await W.activeNumberOf(ids.empX), null);
  });
});
