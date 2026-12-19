import assert from "node:assert/strict";
import { test } from "node:test";
import { prefixSubject, replyDefaults, type ComposeSource } from "./types";

const received: ComposeSource = {
  kind: "in",
  id: "x",
  fromEmail: "raj@acme.test",
  to: ["Sales@Smoke.local", "priya@acme.test"],
  cc: ["boss@acme.test", "Raj <raj@acme.test>"],
  subject: "Proposal",
  account: "sales@smoke.local",
  quotePreview: "",
};

test("reply goes to the sender only", () => {
  assert.deepEqual(replyDefaults("reply", received), { to: ["raj@acme.test"], cc: [], subject: "Re: Proposal" });
});

test("reply all copies everyone else, never our own mailbox or the sender twice", () => {
  assert.deepEqual(replyDefaults("reply_all", received).cc, ["priya@acme.test", "boss@acme.test"]);
});

test("forward starts with no recipients", () => {
  assert.deepEqual(replyDefaults("forward", received), { to: [], cc: [], subject: "Fwd: Proposal" });
});

test("replying to our own sent mail writes to the same people", () => {
  const sent = { ...received, kind: "out" as const, to: ["a@x.test"], cc: ["b@x.test"] };
  assert.deepEqual(replyDefaults("reply_all", sent), { to: ["a@x.test"], cc: ["b@x.test"], subject: "Re: Proposal" });
});

test("subjects aren't prefixed twice", () => {
  assert.equal(prefixSubject("RE: hi", "Re"), "RE: hi");
  assert.equal(prefixSubject("Fw: hi", "Fwd"), "Fw: hi");
  assert.equal(prefixSubject("", "Re"), "Re: (no subject)");
});
