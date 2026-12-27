/**
 * Acceptance tests: one employee per WhatsApp number / mailbox and one per employee; messages belong to the number or
 * mailbox; admins look at one account at a time; the Super Admin only reads.
 * Real MongoDB and Redis; only the calls to Meta's Graph API are stubbed.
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
const { accountFilter, assertCanUseAccount, assertCanUseWhatsappNumber, whatsappAccountFilter } = await import("../lib/accounts");
const { canSeeInbox, currentMailbox } = await import("../lib/inbox-scope");
const M = await import("../models");
const C = await import("./conversation.service");
const W = await import("./wa-assignment.service");
const E = await import("./mailbox-assignment.service");
const { assignLeads } = await import("./assignment.service");
type SessionUser = import("../lib/auth").SessionUser;

const ids = {} as Record<string, string>;
const users = {} as Record<"superAdmin" | "admin" | "empA" | "empB" | "empC" | "adminB" | "empX", SessionUser>;
const msg = (from: string, id: string, text: string) => ({ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } });
const account = (id: string) => M.WhatsappAccount.findById(id).lean().then((a) => a!);
const notified = (user: string, conv: string) => M.Notification.exists({ user, key: `wa:${conv}` }).then(Boolean);
const chatOf = (n: string, waId: string) => M.WaConversation.findOne({ whatsappAccount: n, waId }).lean().then((c) => c!);
const list = (u: SessionUser, account?: string) => C.listConversations(u, { view: "all", page: 1, pageSize: 30, account });

before(async () => {
  await connectDB();
  await mongoose.connection.db!.dropDatabase();
  await Promise.all(Object.values(M).filter((m) => typeof m === "function" && "syncIndexes" in m).map((m) => (m as { syncIndexes: () => Promise<unknown> }).syncIndexes()));

  const [coA, coB] = await M.Company.create([{ name: "Company A" }, { name: "Company B" }]);
  const mk = (name: string, role: "SUPER_ADMIN" | "COMPANY_ADMIN" | "USER", c: typeof coA | null) =>
    M.User.create({ name, email: `${name}@test.local`, passwordHash: "x", role, company: c?._id ?? null, features: ["whatsapp", "leads", "email"] as ("whatsapp" | "leads" | "email")[] });
  const sa = await mk("superAdmin", "SUPER_ADMIN", null);
  const admin = await mk("admin", "COMPANY_ADMIN", coA);
  const [empA, empB, empC] = await Promise.all([mk("empA", "USER", coA), mk("empB", "USER", coA), mk("empC", "USER", coA)]);
  const adminB = await mk("adminB", "COMPANY_ADMIN", coB);
  const empX = await mk("empX", "USER", coB);
  for (const [k, v] of Object.entries({ coA, coB, sa, admin, empA, empB, empC, adminB, empX })) ids[k] = String(v._id);

  const membersA = [ids.admin, ids.empA, ids.empB, ids.empC];
  const membersB = [ids.adminB, ids.empX];
  const session = (id: string, role: SessionUser["role"], company: string | null, members: string[], adminId: string | null): SessionUser => ({
    id, name: id, email: `${id}@test.local`, role, features: ["whatsapp", "leads", "email"], credentialMode: "SHARED",
    company, companyName: "Co", companyAdminId: adminId, memberIds: members,
  });
  users.superAdmin = session(ids.sa, "SUPER_ADMIN", null, [], null);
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

  const creds = encrypt("{}");
  const [m1, m2, m3] = await M.EmailAccount.create([
    { type: "SMTP", email: "one@a.test", credentials: creds, createdBy: admin._id },
    { type: "SMTP", email: "two@a.test", credentials: creds, createdBy: admin._id },
    { type: "SMTP", email: "three@b.test", credentials: creds, createdBy: adminB._id },
  ]);
  Object.assign(ids, { m1: String(m1._id), m2: String(m2._id), m3: String(m3._id) });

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

describe("WhatsApp numbers: one employee each", () => {
  it("assigns Number 1 to Employee A", async () => {
    assert.deepEqual(await W.assignNumber(users.admin, ids.n1, ids.empA), { previousAccountId: null, accountId: ids.n1 });
    assert.ok(await M.Notification.exists({ user: ids.empA, type: "NUMBER_ASSIGNED" }));
  });

  it("refuses to share Number 1 with Employee B, unless it is taken from A", async () => {
    await assert.rejects(W.assignNumber(users.admin, ids.n1, ids.empB), /belongs to empA/);
    await W.assignNumber(users.admin, ids.n1, ids.empB, { replace: true });
    assert.equal(await W.activeNumberOf(ids.empA), null);
    assert.equal(String(await W.activeNumberOf(ids.empB)), ids.n1);
    await W.assignNumber(users.admin, ids.n1, ids.empA, { replace: true });
  });

  it("refuses a second number for Employee A, unless they are moved", async () => {
    await assert.rejects(W.assignNumber(users.admin, ids.n2, ids.empA), /only one WhatsApp number/);
    await W.assignNumber(users.admin, ids.n2, ids.empA, { move: true });
    assert.equal(String(await W.activeNumberOf(ids.empA)), ids.n2);
    assert.equal(await M.WaNumberAssignment.countDocuments({ whatsappAccount: ids.n1, active: true }), 0, "Number 1 is free again");
    await W.assignNumber(users.admin, ids.n1, ids.empA, { move: true });
  });

  it("changes nothing when a request is refused", async () => {
    await W.assignNumber(users.admin, ids.n2, ids.empB);
    // empA already has Number 1, so this is refused, and Number 2 must stay with empB.
    await assert.rejects(W.assignNumber(users.admin, ids.n2, ids.empA, { replace: true }), /only one WhatsApp number/);
    assert.equal(String(await W.activeNumberOf(ids.empB)), ids.n2);
  });

  it("holds under concurrent requests, enforced by the database", async () => {
    await W.removeAssignment(users.admin, ids.n2, ids.empB);
    const race = await Promise.allSettled([W.assignNumber(users.admin, ids.n2, ids.empB), W.assignNumber(users.admin, ids.n2, ids.empC)]);
    assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(await M.WaNumberAssignment.countDocuments({ whatsappAccount: ids.n2, active: true }), 1);
    await assert.rejects(M.WaNumberAssignment.create({ company: ids.coA, whatsappAccount: ids.n2, user: ids.empA }), /E11000/);
    await M.WaNumberAssignment.updateMany({ whatsappAccount: ids.n2 }, { $set: { active: false } });
    await W.assignNumber(users.admin, ids.n2, ids.empB);
  });

  it("keeps numbers inside their company", async () => {
    await assert.rejects(W.assignNumber(users.admin, ids.n1, ids.empX), /from this number's company/);
    await assert.rejects(W.assignNumber(users.adminB, ids.n1, ids.empX), /not found/i);
    await W.assignNumber(users.adminB, ids.n3, ids.empX);
    await assert.rejects(assertCanUseWhatsappNumber(users.empX, ids.n1), /only send from the WhatsApp number assigned to you/);
  });

  it("lets employees send only from their own number, admins from any company number, and the Super Admin from none", async () => {
    await assert.doesNotReject(assertCanUseWhatsappNumber(users.empA, ids.n1));
    await assert.rejects(assertCanUseWhatsappNumber(users.empA, ids.n2), /only send from the WhatsApp number assigned to you/);
    await assert.rejects(assertCanUseWhatsappNumber(users.empC, ids.n1), /No WhatsApp number is assigned to you/);
    await assert.doesNotReject(assertCanUseWhatsappNumber(users.admin, ids.n2));
    await assert.rejects(assertCanUseWhatsappNumber(users.superAdmin, ids.n1), /can read messages but not send/);
    assert.equal(await M.WhatsappAccount.countDocuments(await whatsappAccountFilter(users.superAdmin)), 3);
  });
});

describe("WhatsApp chats belong to their number", () => {
  it("routes replies to the number's employee only", async () => {
    await C.mirrorSentCampaignMessage({ accountId: ids.n1, to: "+15550000101", leadId: ids.lead101, providerMessageId: "wamid.a.1", campaignMessageId: new mongoose.Types.ObjectId(), sentBy: ids.empA, type: "text", text: "Hi from A" });
    await C.mirrorSentCampaignMessage({ accountId: ids.n2, to: "+15550000202", leadId: ids.lead202, providerMessageId: "wamid.b.1", campaignMessageId: new mongoose.Types.ObjectId(), sentBy: ids.empB, type: "text", text: "Hi from B" });
    ids.c101 = String((await chatOf(ids.n1, "+15550000101"))._id);
    ids.c202 = String((await chatOf(ids.n2, "+15550000202"))._id);
    await M.Notification.deleteMany({});
    await C.recordInbound(await account(ids.n1), msg("15550000101", "wamid.in.101", "Hi A"));
    await C.recordInbound(await account(ids.n2), msg("15550000202", "wamid.in.202", "Hi B"));
    assert.equal(await notified(ids.empA, ids.c101), true);
    assert.equal(await notified(ids.empB, ids.c101), false);
    assert.equal(await notified(ids.empB, ids.c202), true);
    assert.equal(await notified(ids.empA, ids.c202), false);
  });

  it("gives a new customer's chat to the number's employee", async () => {
    await M.Notification.deleteMany({});
    await C.recordInbound(await account(ids.n1), msg("15550009999", "wamid.in.new", "Hello?"));
    const c = await chatOf(ids.n1, "+15550009999");
    assert.equal(String(c.assignedUser), ids.empA);
    assert.equal(await notified(ids.empA, String(c._id)), true);
  });

  it("isolates employees: each sees only their own number's chats", async () => {
    await assert.rejects(C.visibleConversation(users.empA, ids.c202), /not found/i);
    await assert.rejects(C.sendFromConversation(users.empA, ids.c202, { type: "text", text: "hi" }), /not found/i);
    assert.deepEqual((await list(users.empB)).items.map((c) => c.id), [ids.c202]);
    assert.equal((await list(users.empA)).total, 2);
    await assert.rejects(C.visibleConversation(users.empX, ids.c101), /not found/i, "other company");
  });

  it("shows admins one number at a time", async () => {
    const first = await list(users.admin);
    assert.equal(first.account, ids.n1, "defaults to the first number");
    assert.equal(first.total, 2);
    const second = await list(users.admin, ids.n2);
    assert.deepEqual(second.items.map((c) => c.id), [ids.c202]);
    assert.equal((await list(users.admin, ids.n3)).account, ids.n1, "another company's number isn't available");
    const sa = await list(users.superAdmin, ids.n3);
    assert.equal(sa.account, ids.n3, "the Super Admin can switch to any number");
    assert.equal(sa.canReply, false);
  });

  it("lets the Company Admin reply as an employee's number", async () => {
    sent.length = 0;
    await C.sendFromConversation(users.admin, ids.c202, { type: "text", text: "Admin here" });
    assert.match(sent[0].url, /\/PN_2\/messages$/);
  });

  it("keeps the Super Admin read-only", async () => {
    await assert.rejects(C.sendFromConversation(users.superAdmin, ids.c202, { type: "text", text: "x" }), /can read chats but not reply/);
    await assert.rejects(C.sendFromConversation(users.superAdmin, ids.c202, { type: "note", text: "x" }), /can read chats but not reply/);
    await assert.rejects(C.setArchived(users.superAdmin, ids.c202, true), /can read chats but not change/);
    const before = (await M.WaConversation.findById(ids.c202).lean())!.unreadCount;
    await C.markConversationRead(users.superAdmin, ids.c202);
    assert.equal((await M.WaConversation.findById(ids.c202).lean())!.unreadCount, before, "stays unread for the employee");
    assert.equal((await C.conversationDetail(users.superAdmin, ids.c202)).conversation.canReply, false);
  });

  it("keeps chats on the number when a lead is reassigned", async () => {
    await assignLeads(null, users.admin, { ids: [ids.lead101], userIds: [ids.empB], mode: "single" });
    assert.equal(String((await M.WaConversation.findById(ids.c101).lean())!.assignedUser), ids.empA);
    await assert.doesNotReject(C.visibleConversation(users.empA, ids.c101));
  });

  it("hands a number's chats to its new employee", async () => {
    await W.removeAssignment(users.admin, ids.n1, ids.empA);
    assert.equal((await M.WaConversation.findById(ids.c101).lean())!.assignedUser, null, "no employee: the Company Admin answers");
    await W.assignNumber(users.admin, ids.n1, ids.empC, { move: true });
    assert.equal(String((await M.WaConversation.findById(ids.c101).lean())!.assignedUser), ids.empC);
    await assert.rejects(C.visibleConversation(users.empA, ids.c101), /not found/i);
    await assert.doesNotReject(C.visibleConversation(users.empC, ids.c101));
    assert.equal(await M.WaMessage.countDocuments({ conversation: ids.c101 }), 2, "history kept");
  });

  it("ignores a duplicate webhook", async () => {
    const before = await M.WaMessage.countDocuments({ conversation: ids.c202 });
    assert.equal(await C.recordInbound(await account(ids.n2), msg("15550000202", "wamid.in.202", "Hi B")), false);
    assert.equal(await M.WaMessage.countDocuments({ conversation: ids.c202 }), before);
  });

  it("frees a removed number's employee", async () => {
    await W.endAssignmentsForNumber(ids.n3, ids.adminB);
    assert.equal(await W.activeNumberOf(ids.empX), null);
  });
});

describe("Mailboxes: one employee each", () => {
  it("assigns a mailbox to one employee only", async () => {
    await E.assignMailbox(users.admin, ids.m1, ids.empA);
    await assert.rejects(E.assignMailbox(users.admin, ids.m1, ids.empB), /belongs to empA/);
    await assert.rejects(E.assignMailbox(users.admin, ids.m2, ids.empA), /only one mailbox/);
    await E.assignMailbox(users.admin, ids.m2, ids.empB);
  });

  it("moves and takes mailboxes in one step when asked", async () => {
    await E.assignMailbox(users.admin, ids.m2, ids.empA, { move: true, replace: true });
    assert.equal(String((await M.EmailAccount.findById(ids.m2).lean())!.assignedUser), ids.empA);
    assert.equal((await M.EmailAccount.findById(ids.m1).lean())!.assignedUser, null, "A's old mailbox is free");
    await E.assignMailbox(users.admin, ids.m1, ids.empB);
  });

  it("enforces one mailbox per employee in the database", async () => {
    await assert.rejects(M.EmailAccount.updateOne({ _id: ids.m1 }, { $set: { assignedUser: ids.empA } }), /E11000/);
  });

  it("keeps mailboxes inside their company", async () => {
    await assert.rejects(E.assignMailbox(users.adminB, ids.m1, ids.empX), /not found/i);
    await assert.rejects(E.assignMailbox(users.admin, ids.m1, ids.empX), /from this mailbox's company/);
  });

  it("lets an employee connect only one mailbox of their own", async () => {
    await assert.rejects(E.ownMailboxSet(users.empA, "new@a.test"), /already have a mailbox/);
    assert.deepEqual(await E.ownMailboxSet(users.empA, "two@a.test"), { assignedUser: new mongoose.Types.ObjectId(ids.empA) }, "reconnecting their own is fine");
    assert.deepEqual(await E.ownMailboxSet(users.admin, "new@a.test"), {}, "admin mailboxes start unassigned");
  });

  it("lets employees use only their own mailbox, and the Super Admin none", async () => {
    assert.deepEqual((await M.EmailAccount.find(await accountFilter(users.empA)).lean()).map((m) => String(m._id)), [ids.m2]);
    await assert.doesNotReject(assertCanUseAccount(users.empA, M.EmailAccount, ids.m2));
    await assert.rejects(assertCanUseAccount(users.empA, M.EmailAccount, ids.m1), /only send from the mailbox assigned to you/);
    await assert.doesNotReject(assertCanUseAccount(users.admin, M.EmailAccount, ids.m1));
    await assert.rejects(assertCanUseAccount(users.superAdmin, M.EmailAccount, ids.m1), /can read messages but not send/);
  });

  it("shows mail by mailbox: employees their own, admins one at a time", async () => {
    const mail = (box: string) => ({ emailAccount: box, fromEmail: "client@x.test", messageId: `<${box}@x>`, receivedAt: new Date() });
    const [inM1, inM2] = await M.InboxMessage.create([mail(ids.m1), mail(ids.m2)]);
    assert.equal(await canSeeInbox(users.empA, inM2), true);
    assert.equal(await canSeeInbox(users.empA, inM1), false);
    assert.equal(await canSeeInbox(users.adminB, inM1), false);
    assert.equal(await canSeeInbox(users.superAdmin, inM1), true);
    assert.equal(String(await currentMailbox(users.admin, ids.m2)), ids.m2);
    assert.equal(String(await currentMailbox(users.admin, ids.m3)), ids.m1, "another company's mailbox falls back to the first");
    assert.equal(String(await currentMailbox(users.empA, ids.m1)), ids.m2, "employees always get their own");
    assert.equal(await currentMailbox(users.empC, null), null);
  });
});
