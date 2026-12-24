import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { menuChoice, pickAutoReply } from "./wa-auto-reply";

describe("menu choice", () => {
  it("accepts a number on its own, however it is typed", () => {
    for (const t of ["1", " 1 ", "1.", "1)", "1️⃣", "१", "Option 1", "option1"]) assert.equal(menuChoice(t), "1", t);
  });
  it("leaves real messages alone", () => {
    for (const t of ["", null, undefined, "0", "12", "1 course fee?", "class 1", "I have 2 kids", "hello"]) assert.equal(menuChoice(t), null, String(t));
  });
});

describe("auto-reply", () => {
  const cfg = { enabled: true, greeting: "Welcome", options: [{ key: "1", reply: "Student info" }, { key: "2", reply: "" }] };
  it("greets the first message only, whatever it says", () => {
    assert.deepEqual(pickAutoReply(cfg, { text: "1", isFirst: true, lastOutboundWasAuto: false }), { kind: "greeting", text: "Welcome" });
    assert.equal(pickAutoReply(cfg, { text: "hi", isFirst: false, lastOutboundWasAuto: true }), null);
  });
  it("answers menu numbers until a person joins the chat", () => {
    assert.deepEqual(pickAutoReply(cfg, { text: "1", isFirst: false, lastOutboundWasAuto: true }), { kind: "option", text: "Student info" });
    assert.equal(pickAutoReply(cfg, { text: "1", isFirst: false, lastOutboundWasAuto: false }), null);
  });
  it("sends nothing when off, empty, or the number isn't on the menu", () => {
    assert.equal(pickAutoReply({ ...cfg, enabled: false }, { text: "hi", isFirst: true, lastOutboundWasAuto: false }), null);
    assert.equal(pickAutoReply(undefined, { text: "hi", isFirst: true, lastOutboundWasAuto: false }), null);
    assert.equal(pickAutoReply({ ...cfg, greeting: " " }, { text: "hi", isFirst: true, lastOutboundWasAuto: false }), null);
    for (const text of ["2", "3"]) assert.equal(pickAutoReply(cfg, { text, isFirst: false, lastOutboundWasAuto: true }), null);
  });
});
