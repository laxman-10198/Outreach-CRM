/**
 * Integration test for the multi-employee WhatsApp flow, against a real MongoDB and Redis.
 * Uses its own database (`<name>_test`, dropped at the end). Only the outbound calls to Meta's Graph API are stubbed.
 *
 *   npm run test:integration (needs MongoDB + Redis)
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// Point at a throwaway database before anything reads the environment.
const base = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/laximo_crm";
process.env.MONGODB_URI = base.replace(/\/([^/?]+)(\?|$)/, (_, db: string, q: string) => `/${db}_test${q}`);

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
const M = await import("../models");
const C = await import("./conversation.service");
const { assignLeads } = await import("./assignment.service");
const { handleWhatsappInbound } = await import("./events.service");
const { sendAutoReply } = await import("./auto-reply.service");
const { templateFilter, canEditTemplate } = await import("../lib/scope");
type SessionUser = import("../lib/auth").SessionUser;

const ids = {} as Record<string, string>;
const session = (id: string, role: SessionUser["role"], company: string | null, members: string[], features: SessionUser["features"] = ["whatsapp", "leads"]): SessionUser => ({
  id,
  name: id,
  email: `${id}@test.local`,
  role,
  features,
  credentialMode: "SHARED",
  company,
  companyName: "Co",
  companyAdminId: ids.admin ?? null,
  memberIds: members,
});
let admin: SessionUser, empA: SessionUser, empB: SessionUser, outsider: SessionUser;
const msg = (from: string, id: string, text: string, ts = Math.floor(Date.now() / 1000)) => ({ from, id, timestamp: String(ts), type: "text", text: { body: text } });

before(async () => {
  await connectDB();
  await mongoose.connection.db!.dropDatabase();
  await Promise.all(Object.values(M).filter((m) => typeof m === "function" && "syncIndexes" in m).map((m) => (m as { syncIndexes: () => Promise<unknown> }).syncIndexes()));

  const company = await M.Company.create({ name: "Acme" });
  const other = await M.Company.create({ name: "Other" });
  const mk = (name: string, role: "COMPANY_ADMIN" | "USER", c: InstanceType<typeof mongoose.Types.ObjectId>) =>
    M.User.create({ name, email: `${name}@test.local`, passwordHash: "x", role, company: c, features: ["whatsapp", "leads"] as ("whatsapp" | "leads")[] });
  const [a, e1, e2, x] = await Promise.all([mk("admin", "COMPANY_ADMIN", company._id), mk("empA", "USER", company._id), mk("empB", "USER", company._id), mk("outsider", "USER", other._id)]);
  Object.assign(ids, { company: String(company._id), admin: String(a._id), empA: String(e1._id), empB: String(e2._id), outsider: String(x._id) });
  const members = [ids.admin, ids.empA, ids.empB];
  admin = session(ids.admin, "COMPANY_ADMIN", ids.company, members);
  empA = session(ids.empA, "USER", ids.company, members);
  empB = session(ids.empB, "USER", ids.company, members);
  outsider = session(ids.outsider, "USER", String(other._id), [ids.outsider]);

  const token = encrypt("test-token");
  const [n1, n2] = await M.WhatsappAccount.create([
    { name: "Number A", phoneNumberId: "PN_A", wabaId: "WABA", accessToken: token, createdBy: a._id, company: company._id },
    { name: "Number B", phoneNumberId: "PN_B", wabaId: "WABA", accessToken: token, createdBy: a._id, company: company._id },
  ]);
  await M.WaNumberAssignment.create([
    { company: company._id, whatsappAccount: n1._id, user: e1._id },
    { company: company._id, whatsappAccount: n2._id, user: e2._id },
  ]);
  ids.n1 = String(n1._id);
  ids.n2 = String(n2._id);

  const biz = await M.Business.create({ name: "Client A Ltd", normalizedPhone: "+15550001111" });
  const lead = await M.Lead.create({ business: biz._id, name: "Client A Ltd", phone: "+15550001111", owner: e1._id, createdBy: e1._id });
  await M.Contact.create({ lead: lead._id, business: biz._id, phone: "+15550001111", normalizedPhone: "+15550001111", isPrimary: true });
  ids.lead = String(lead._id);
});

after(async () => {
  await mongoose.connection.db?.dropDatabase();
  await mongoose.disconnect();
  const { redis } = await import("../lib/redis");
  redis().disconnect();
  const g = globalThis as unknown as { __rtSub?: { disconnect: () => void } };
  g.__rtSub?.disconnect();
});

describe("WhatsApp inbox, end to end", () => {
  const account = (id: string) => M.WhatsappAccount.findById(id).lean().then((a) => a!);

  it("routes a known customer's message to the lead owner's chat, once", async () => {
    assert.equal(await C.recordInbound(await account(ids.n1), msg("15550001111", "wamid.in.1", "Hello"), "Client A"), true);
    assert.equal(await C.recordInbound(await account(ids.n1), msg("15550001111", "wamid.in.1", "Hello")), false, "duplicate webhook ignored");
    const conv = await M.WaConversation.findOne({ whatsappAccount: ids.n1 }).lean();
    assert.ok(conv);
    ids.conv1 = String(conv._id);
    assert.equal(String(conv.assignedUser), ids.empA);
    assert.equal(String(conv.lead), ids.lead);
    assert.equal(conv.unreadCount, 1);
    assert.equal(conv.profileName, "Client A");
    assert.ok(await M.Notification.exists({ user: ids.empA, type: "WHATSAPP_MESSAGE" }));
  });

  it("gives an unknown customer's chat to the number's employee", async () => {
    await C.recordInbound(await account(ids.n2), msg("15559990000", "wamid.in.2", "Price?"));
    const conv = await M.WaConversation.findOne({ whatsappAccount: ids.n2 }).lean();
    assert.equal(String(conv!.assignedUser), ids.empB);
    assert.equal(conv!.lead, null);
    ids.conv2 = String(conv!._id);
    assert.ok(await M.Notification.exists({ user: ids.empB, type: "WHATSAPP_MESSAGE" }));
    await assert.rejects(C.visibleConversation(empA, ids.conv2), /not found/i);
  });

  it("isolates chats between employees and companies", async () => {
    await assert.doesNotReject(C.visibleConversation(empA, ids.conv1));
    await assert.doesNotReject(C.visibleConversation(admin, ids.conv1));
    await assert.rejects(C.visibleConversation(empB, ids.conv1), /not found/i);
    await assert.rejects(C.visibleConversation(outsider, ids.conv1), /not found/i);
    const listA = await C.listConversations(empA, { view: "all", page: 1, pageSize: 30 });
    assert.deepEqual(listA.items.map((c) => c.id), [ids.conv1]);
    // Admins see one number at a time.
    assert.deepEqual((await C.listConversations(admin, { view: "all", page: 1, pageSize: 30, account: ids.n1 })).items.map((c) => c.id), [ids.conv1]);
    assert.deepEqual((await C.listConversations(admin, { view: "all", page: 1, pageSize: 30, account: ids.n2 })).items.map((c) => c.id), [ids.conv2]);
  });

  it("replies from the chat's own number and logs it on the lead", async () => {
    await assert.rejects(C.sendFromConversation(empB, ids.conv1, { type: "text", text: "hi" }), /not found/i);
    sent.length = 0;
    await C.sendFromConversation(empA, ids.conv1, { type: "text", text: "Hi! How can I help?" });
    assert.equal(sent.length, 1);
    assert.match(sent[0].url, /\/PN_A\/messages$/, "sent from Number A");
    assert.equal((sent[0].body as { to: string }).to, "15550001111");
    const out = await M.WaMessage.findOne({ conversation: ids.conv1, direction: "OUT" }).lean();
    assert.equal(out!.status, "SENT");
    assert.ok(await M.CampaignMessage.exists({ lead: ids.lead, providerMessageId: out!.providerMessageId }));
    ids.out1 = out!.providerMessageId!;
  });

  it("only moves delivery status forward", async () => {
    await C.applyStatus({ id: ids.out1, status: "read" });
    await C.applyStatus({ id: ids.out1, status: "delivered" });
    assert.equal((await M.WaMessage.findOne({ providerMessageId: ids.out1 }).lean())!.status, "READ");
  });

  it("keeps internal notes off WhatsApp", async () => {
    sent.length = 0;
    await C.sendFromConversation(empA, ids.conv1, { type: "note", text: "Asked for a quote" });
    assert.equal(sent.length, 0);
    assert.ok(await M.WaMessage.exists({ conversation: ids.conv1, direction: "NOTE" }));
  });

  it("refuses free text once the 24-hour window has closed", async () => {
    await M.WaConversation.updateOne({ _id: ids.conv1 }, { $set: { lastInboundAt: new Date(Date.now() - 25 * 3600_000) } });
    await assert.rejects(C.sendFromConversation(empA, ids.conv1, { type: "text", text: "late" }), /24-hour window/);
  });

  it("reassigns the lead but leaves its chat on the number", async () => {
    const r = await assignLeads(null, admin, { ids: [ids.lead], userIds: [ids.empB], mode: "single" });
    assert.equal(r.assigned, 1);
    const conv = await M.WaConversation.findById(ids.conv1).lean();
    assert.equal(String(conv!.assignedUser), ids.empA, "the chat belongs to Number A's employee");
    assert.ok(await M.Notification.exists({ user: ids.empB, type: "LEAD_ASSIGNED" }));
    await assert.doesNotReject(C.visibleConversation(empA, ids.conv1));
    await assert.rejects(C.visibleConversation(empB, ids.conv1), /not found/i);
    assert.ok(await M.Activity.exists({ lead: ids.lead, type: "LEAD_ASSIGNED" }));
  });

  it("does not let an employee assign leads across companies", async () => {
    await assert.rejects(assignLeads(null, admin, { ids: [ids.lead], userIds: [ids.outsider], mode: "single" }), /company/i);
  });

  it("blocks replies after STOP until the customer opts back in", async () => {
    const stop = msg("15550001111", "wamid.in.3", "STOP");
    await C.recordInbound(await account(ids.n1), stop);
    await handleWhatsappInbound(stop, new Set([ids.admin, ids.empA, ids.empB]));
    await assert.rejects(C.sendFromConversation(empA, ids.conv1, { type: "text", text: "?" }), /opted out/i);
    const start = msg("15550001111", "wamid.in.4", "START");
    await C.recordInbound(await account(ids.n1), start);
    await handleWhatsappInbound(start, new Set([ids.admin, ids.empA, ids.empB]));
    await assert.doesNotReject(C.sendFromConversation(empA, ids.conv1, { type: "text", text: "Welcome back" }));
  });
});

describe("auto-reply", () => {
  const receive = async (from: string, id: string, text: string, ts?: number) => {
    const account = (await M.WhatsappAccount.findById(ids.n2).lean())!;
    sent.length = 0;
    if (await C.recordInbound(account, msg(from, id, text, ts))) await sendAutoReply(id);
    return sent.map((s) => (s.body as { text?: { body: string } }).text?.body);
  };
  const chat = (waId: string) => M.WaConversation.findOne({ whatsappAccount: ids.n2, waId }).lean().then((c) => c!);

  it("is off by default", async () => {
    assert.deepEqual(await receive("15557770000", "wamid.ar.0", "hi"), []);
  });

  it("greets a new customer once, then answers menu numbers", async () => {
    await M.WhatsappAccount.updateOne({ _id: ids.n2 }, { $set: { autoReply: { enabled: true, greeting: "Welcome!", options: [{ key: "1", reply: "Courses" }, { key: "4", reply: "Support" }] } } });
    assert.deepEqual(await receive("15557770001", "wamid.ar.1", "hello"), ["Welcome!"]);
    assert.deepEqual(await receive("15557770001", "wamid.ar.1", "hello"), [], "duplicate webhook");
    assert.deepEqual(await receive("15557770001", "wamid.ar.2", "hello again"), []);
    assert.deepEqual(await receive("15557770001", "wamid.ar.3", "1\uFE0F\u20E3"), ["Courses"]);
    assert.deepEqual(await receive("15557770001", "wamid.ar.4", "4"), ["Support"]);
    const c = await chat("+15557770001");
    assert.equal(c.unreadCount, 4, "still unread for the team");
    assert.equal(await M.WaMessage.countDocuments({ conversation: c._id, direction: "OUT", auto: true }), 3);
    const shown = (await C.conversationDetail(admin, String(c._id))).messages.filter((m) => m.direction === "OUT");
    assert.ok(shown.every((m) => m.sentBy === "Auto-reply"));
  });

  it("steps back once a person replies", async () => {
    await C.sendFromConversation(admin, String((await chat("+15557770001"))._id), { type: "text", text: "How many children?" });
    assert.deepEqual(await receive("15557770001", "wamid.ar.5", "1"), []);
  });

  it("does not greet people who wrote before it was on, STOP, or day-old messages", async () => {
    assert.deepEqual(await receive("15557770000", "wamid.ar.6", "hi"), []);
    assert.deepEqual(await receive("15557770002", "wamid.ar.7", "STOP"), []);
    assert.deepEqual(await receive("15557770003", "wamid.ar.8", "hi", Math.floor(Date.now() / 1000) - 25 * 3600), []);
  });

  it("does nothing while the number is off", async () => {
    await M.WhatsappAccount.updateOne({ _id: ids.n2 }, { $set: { active: false } });
    assert.deepEqual(await receive("15557770004", "wamid.ar.9", "hi"), []);
    await M.WhatsappAccount.updateOne({ _id: ids.n2 }, { $set: { active: true } });
  });
});

describe("team and personal templates", () => {
  it("shows employees team templates and only their own personal ones", async () => {
    const oid = (id: string) => new mongoose.Types.ObjectId(id);
    const base = { channel: "EMAIL" as const, subject: "S", html: "<p>x</p>", company: oid(ids.company) };
    const team = await M.Template.create({ ...base, name: "Team intro", owner: null, createdBy: oid(ids.admin) });
    const mineA = await M.Template.create({ ...base, name: "Intro", owner: oid(ids.empA), createdBy: oid(ids.empA) });
    // Same name, different owner: allowed.
    const mineB = await M.Template.create({ ...base, name: "Intro", owner: oid(ids.empB), createdBy: oid(ids.empB) });
    const names = async (u: SessionUser) => (await M.Template.find(templateFilter(u)).lean()).map((t) => String(t._id)).sort();
    assert.deepEqual(await names(empA), [String(team._id), String(mineA._id)].sort());
    assert.deepEqual(await names(empB), [String(team._id), String(mineB._id)].sort());
    assert.equal((await names(admin)).length, 3);
    assert.deepEqual(await names(outsider), []);

    assert.equal(canEditTemplate(empA, mineA), true);
    assert.equal(canEditTemplate(empA, mineB), false);
    assert.equal(canEditTemplate(empA, team), false);
    assert.equal(canEditTemplate(admin, mineB), true);
    assert.equal(canEditTemplate(outsider, team), false);
  });
});
