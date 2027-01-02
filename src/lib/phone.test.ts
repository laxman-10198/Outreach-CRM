import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPhoneOk, joinPhone, phoneCountries, splitPhone } from "./phone";

describe("phone numbers with a country", () => {
  it("saves full international form", () => {
    assert.equal(joinPhone("IN", "98765 43210"), "+919876543210");
    assert.equal(joinPhone("IN", "098765 43210"), "+919876543210");
    assert.equal(joinPhone("US", "(212) 555-0147"), "+12125550147");
    assert.equal(joinPhone("IN", ""), "");
  });

  it("flags numbers that aren't valid for the country", () => {
    const bad = joinPhone("IN", "12345");
    assert.equal(bad, "+9112345");
    assert.equal(isPhoneOk(bad), false);
    assert.equal(isPhoneOk("+919876543210"), true);
    assert.equal(isPhoneOk(""), true);
  });

  it("reads a saved number back into country + number", () => {
    assert.deepEqual(splitPhone("+12125550147", "IN"), { country: "US", national: "(212) 555-0147" });
    assert.equal(splitPhone("+919876543210", "IN").country, "IN");
    assert.deepEqual(splitPhone("", "IN"), { country: "IN", national: "" });
    assert.deepEqual(splitPhone("98765 43210", "IN"), { country: "IN", national: "98765 43210" }, "old numbers without a code keep the default");
  });

  it("lists every country with name, code and flag", () => {
    const list = phoneCountries();
    assert.ok(list.length > 200);
    const india = list.find((c) => c.iso === "IN");
    assert.deepEqual(india, { iso: "IN", name: "India", code: "91", flag: "🇮🇳" });
  });
});
