import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mediaKindFor, nextStatus, parseInbound, roundRobin, toWaId, windowState, WA_WINDOW_MS } from "./whatsapp-rules";
import { shouldDeliver } from "../services/realtime.service";

describe("24-hour customer-service window", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  it("is closed when the customer never wrote", () => {
    assert.deepEqual(windowState(null, now), { open: false, expiresAt: null });
  });
  it("is open just inside 24h and closed just after", () => {
    assert.equal(windowState(new Date(now - WA_WINDOW_MS + 1000), now).open, true);
    assert.equal(windowState(new Date(now - WA_WINDOW_MS - 1000), now).open, false);
  });
  it("reports when it closes", () => {
    const last = new Date(now - 3600_000);
    assert.equal(windowState(last, now).expiresAt?.getTime(), last.getTime() + WA_WINDOW_MS);
  });
});

describe("parseInbound", () => {
  const base = { from: "15551234567", id: "wamid.1", timestamp: "1766000000" };
  it("reads text and reply context", () => {
    const p = parseInbound({ ...base, type: "text", text: { body: "Hi there" }, context: { id: "wamid.0" } });
    assert.equal(p.type, "text");
    assert.equal(p.text, "Hi there");
    assert.equal(p.contextId, "wamid.0");
    assert.equal(p.preview, "Hi there");
  });
  it("reads media with caption and document filenames", () => {
    const img = parseInbound({ ...base, type: "image", image: { id: "m1", mime_type: "image/jpeg", caption: "menu" } });
    assert.equal(img.type, "image");
    assert.deepEqual(img.media, { id: "m1", mimeType: "image/jpeg", sha256: undefined, caption: "menu", filename: undefined });
    const doc = parseInbound({ ...base, type: "document", document: { id: "m2", filename: "quote.pdf" } });
    assert.equal(doc.preview, "📄 quote.pdf");
  });
  it("points reactions at the message reacted to", () => {
    const r = parseInbound({ ...base, type: "reaction", reaction: { message_id: "wamid.9", emoji: "👍" } });
    assert.equal(r.type, "reaction");
    assert.equal(r.contextId, "wamid.9");
    assert.equal(r.reaction, "👍");
  });
  it("reads button and list replies", () => {
    assert.equal(parseInbound({ ...base, type: "button", button: { text: "Yes" } }).text, "Yes");
    assert.equal(parseInbound({ ...base, type: "interactive", interactive: { list_reply: { title: "Option B" } } }).text, "Option B");
  });
  it("marks unknown types unsupported", () => {
    assert.equal(parseInbound({ ...base, type: "order" }).type, "unsupported");
  });
});

describe("media checks", () => {
  it("accepts WhatsApp types within size limits", () => {
    assert.deepEqual(mediaKindFor("image/png", 1000), { kind: "image" });
    assert.deepEqual(mediaKindFor("application/pdf", 1000), { kind: "document" });
    assert.deepEqual(mediaKindFor("audio/ogg; codecs=opus", 1000), { kind: "audio" });
  });
  it("rejects oversize, empty and unsupported files", () => {
    assert.ok("error" in mediaKindFor("image/jpeg", 6 * 1024 * 1024));
    assert.ok("error" in mediaKindFor("image/jpeg", 0));
    assert.ok("error" in mediaKindFor("image/svg+xml", 100));
    assert.ok("error" in mediaKindFor("text/html", 100));
  });
});

describe("delivery status ordering", () => {
  it("only moves forward", () => {
    assert.equal(nextStatus("PENDING", "sent"), "SENT");
    assert.equal(nextStatus("SENT", "read"), "READ");
    assert.equal(nextStatus("READ", "delivered"), null);
    assert.equal(nextStatus("DELIVERED", "delivered"), null);
  });
  it("always applies failures once", () => {
    assert.equal(nextStatus("DELIVERED", "failed"), "FAILED");
    assert.equal(nextStatus("FAILED", "failed"), null);
  });
});

describe("round-robin assignment", () => {
  it("deals items out in turn", () => {
    const { pairs, last } = roundRobin(["a", "b", "c", "d", "e"], ["u1", "u2"]);
    assert.deepEqual(pairs.map((p) => p.userId), ["u1", "u2", "u1", "u2", "u1"]);
    assert.equal(last, "u1");
  });
  it("continues the rotation from the last user", () => {
    const { pairs } = roundRobin(["a", "b"], ["u1", "u2", "u3"], "u2");
    assert.deepEqual(pairs.map((p) => p.userId), ["u3", "u1"]);
  });
  it("starts over when the last user is no longer in the list", () => {
    assert.equal(roundRobin(["a"], ["u1", "u2"], "gone").pairs[0].userId, "u1");
  });
  it("needs at least one user", () => {
    assert.throws(() => roundRobin(["a"], []));
  });
});

describe("realtime delivery scope", () => {
  const emp = { id: "e1", role: "USER", company: "c1" };
  it("keeps events inside the company", () => {
    assert.equal(shouldDeliver({ company: "c1", kind: "message" }, emp), true);
    assert.equal(shouldDeliver({ company: "c2", kind: "message" }, emp), false);
    assert.equal(shouldDeliver({ company: null, kind: "message" }, emp), false);
  });
  it("targets notifications at named users only", () => {
    assert.equal(shouldDeliver({ company: "c1", users: ["e2"], kind: "notification" }, emp), false);
    assert.equal(shouldDeliver({ company: "c1", users: ["e1"], kind: "notification" }, emp), true);
  });
  it("lets the Super Admin see every company", () => {
    assert.equal(shouldDeliver({ company: "c9", kind: "message" }, { id: "s", role: "SUPER_ADMIN", company: null }), true);
  });
});

it("formats wa ids without the plus", () => {
  assert.equal(toWaId("+44 20 7946 0958"), "442079460958");
});
