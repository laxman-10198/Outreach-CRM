/**
 * Integration test for the platform WhatsApp webhook, against a real MongoDB and Redis.
 * Uses its own database (`<name>_test_webhook`, dropped at the end). No calls go to Meta.
 *
 *   npm run test:integration (needs MongoDB + Redis)
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

const base = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/laximo_crm";
process.env.MONGODB_URI = base.replace(/\/([^/?]+)(\?|$)/, (_, db: string, q: string) => `/${db}_test_webhook${q}`);

const { default: mongoose } = await import("mongoose");
const { NextRequest } = await import("next/server");
const { connectDB } = await import("../lib/db");
const { encrypt, hmacHex } = await import("../lib/crypto");
const M = await import("../models");
const Cred = await import("./credential.service");
const Hook = await import("../../app/api/webhooks/whatsapp/route");
type SessionUser = import("../lib/auth").SessionUser;

const session = (id: string, role: SessionUser["role"], company: string | null): SessionUser => ({
  id,
  name: id,
  email: `${id}@test.local`,
  role,
  features: ["whatsapp"],
  credentialMode: "SHARED",
  company,
  companyName: "Co",
  companyAdminId: null,
  memberIds: [id],
});
let superAdmin: SessionUser, companyAdmin: SessionUser;
const ids = {} as Record<string, string>;

const verify = (token: string) =>
  Hook.GET(new NextRequest(`http://x/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(token)}&hub.challenge=CH42`));
const deliver = (secret: string, phoneNumberId: string, from: string, id: string) => {
  const raw = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: phoneNumberId }, messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "hi" } }] } }] }],
  });
  return Hook.POST(new NextRequest("http://x/api/webhooks/whatsapp", { method: "POST", body: raw, headers: { "x-hub-signature-256": `sha256=${hmacHex(secret, raw)}` } }));
};

before(async () => {
  await connectDB();
  await mongoose.connection.db!.dropDatabase();
  await Promise.all(Object.values(M).filter((m) => typeof m === "function" && "syncIndexes" in m).map((m) => (m as { syncIndexes: () => Promise<unknown> }).syncIndexes()));
  const [c1, c2] = await M.Company.create([{ name: "Acme" }, { name: "Beta" }]);
  const mk = (name: string, role: "SUPER_ADMIN" | "COMPANY_ADMIN", company: InstanceType<typeof mongoose.Types.ObjectId> | null) =>
    M.User.create({ name, email: `${name}@test.local`, passwordHash: "x", role, company, features: ["whatsapp"] });
  const [sa, a1, a2] = await Promise.all([mk("sa", "SUPER_ADMIN", null), mk("a1", "COMPANY_ADMIN", c1._id), mk("a2", "COMPANY_ADMIN", c2._id)]);
  superAdmin = session(String(sa._id), "SUPER_ADMIN", null);
  companyAdmin = session(String(a1._id), "COMPANY_ADMIN", String(c1._id));
  const token = encrypt("t");
  const [n1, n2] = await M.WhatsappAccount.create([
    { name: "Acme number", phoneNumberId: "PN_ACME", wabaId: "W", accessToken: token, createdBy: a1._id, company: c1._id },
    { name: "Beta number", phoneNumberId: "PN_BETA", wabaId: "W", accessToken: token, createdBy: a2._id, company: c2._id },
  ]);
  Object.assign(ids, { c1: String(c1._id), c2: String(c2._id), n1: String(n1._id), n2: String(n2._id) });
});

after(async () => {
  await mongoose.connection.db!.dropDatabase();
  await mongoose.disconnect();
  const { redis } = await import("../lib/redis");
  redis().disconnect();
  (globalThis as unknown as { __rtSub?: { disconnect: () => void } }).__rtSub?.disconnect();
});

describe("Platform WhatsApp webhook", () => {
  it("is a Super Admin key: Company Admins can't see or set it", async () => {
    assert.ok(Cred.visibleProviders(superAdmin).includes("whatsapp_webhook"));
    assert.ok(!Cred.visibleProviders(companyAdmin).includes("whatsapp_webhook"));
    await assert.rejects(Cred.saveCredential("whatsapp_webhook", "COMPANY", companyAdmin, { appSecret: "s", verifyToken: "v" }), /Super Admin/);
  });

  it("refuses verification before any token is set", async () => {
    assert.equal((await verify("anything")).status, 403);
    assert.equal((await verify("")).status, 403);
  });

  it("generates a 32-character letters-and-digits token, saved at once; a new one replaces the old", async () => {
    await assert.rejects(Cred.regenerateWhatsappVerifyToken(companyAdmin), /Super Admin/);
    const first = await Cred.regenerateWhatsappVerifyToken(superAdmin);
    assert.match(first, /^[A-Za-z0-9]{32}$/);
    const ok = await verify(first);
    assert.equal(ok.status, 200);
    assert.equal(await ok.text(), "CH42");

    const second = await Cred.regenerateWhatsappVerifyToken(superAdmin);
    assert.notEqual(second, first);
    assert.equal((await verify(first)).status, 403, "old token stops working");
    assert.equal((await verify(second)).status, 200);
  });

  it("keeps the app secret when the token is regenerated", async () => {
    await Cred.saveCredential("whatsapp_webhook", "PLATFORM", superAdmin, { appSecret: "platform-secret" });
    const token = await Cred.regenerateWhatsappVerifyToken(superAdmin);
    const saved = await Cred.resolveCredential("whatsapp_webhook");
    assert.equal(saved?.values.appSecret, "platform-secret");
    assert.equal(saved?.values.verifyToken, token);
  });

  it("accepts events signed with the platform secret, for any company's number, and rejects others", async () => {
    assert.equal((await deliver("wrong-secret", "PN_ACME", "919800000001", "wamid.bad")).status, 401);
    assert.equal((await deliver("platform-secret", "PN_ACME", "919800000001", "wamid.acme")).status, 200);
    assert.equal((await deliver("platform-secret", "PN_BETA", "919800000002", "wamid.beta")).status, 200);
    assert.equal((await deliver("platform-secret", "PN_UNKNOWN", "919800000003", "wamid.none")).status, 200);

    const chats = await M.WaConversation.find().select("company whatsappAccount waId").lean();
    const acme = chats.find((c) => String(c.whatsappAccount) === ids.n1);
    const beta = chats.find((c) => String(c.whatsappAccount) === ids.n2);
    assert.equal(String(acme?.company), ids.c1);
    assert.equal(String(beta?.company), ids.c2);
    assert.equal(chats.length, 2, "an unknown number creates nothing");
  });
});
